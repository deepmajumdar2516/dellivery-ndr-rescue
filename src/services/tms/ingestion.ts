import { getPrismaClient } from "@/lib/database/prisma";
import type { Repository } from "@/lib/database/repository";
import { deriveOrderId } from "@/lib/utils/cn";
import { maskPhoneNumber } from "@/services/privacy/pii-masking";
import type { ShipmentRecord } from "@/types/domain";
import type { TmsNdrEvent } from "./types";

/**
 * Ingests a TMS or pilot-pack NDR event into PostgreSQL safely:
 * - Upserts Brand automatically
 * - Masks customer phone number before storing (raw phone never persisted)
 * - Records an NDR_RECEIVED event in the shipment timeline only on first creation
 */
export async function ingestNdrEvent(
  repo: Repository,
  event: TmsNdrEvent,
  source: "tms_sync" | "pilot_import" | "eval_api" | "webhook" = "tms_sync"
): Promise<{ shipment: ShipmentRecord; created: boolean }> {
  const existing = await repo.getShipmentByAwb(event.awb);
  const brand = await repo.upsertBrand(event.brand || "Dellivery Partner");

  const attemptedAt = event.attempted_at ? new Date(event.attempted_at) : new Date();
  const validAttemptedAt = Number.isNaN(attemptedAt.getTime()) ? new Date() : attemptedAt;

  const shipment = await repo.upsertShipment({
    awb: event.awb,
    ndrId: event.ndr_id ?? null,
    orderId: deriveOrderId(event.ndr_id, event.awb),
    customerName: event.customer?.name || "Customer",
    maskedPhone: maskPhoneNumber(event.customer?.phone),
    deliveryAddress: event.address?.line1 || "Not provided",
    landmark: event.address?.landmark ?? null,
    pincode: event.address?.pincode || "",
    city: event.address?.city || "",
    brandId: brand.id,
    ndrReason: event.reason_code || "OTHER",
    courierRemark: event.courier_remark ?? null,
    deliveryStatus: event.status === "closed" ? "RESOLVED" : "NDR",
    attemptCount: event.attempt_no ?? 1,
    paymentMode: event.payment_mode || "COD",
    codAmount: event.cod_amount ?? 0,
    preferredLanguage: event.customer?.preferred_language ?? null,
    items: event.items ?? null,
    source,
    attemptedAt: validAttemptedAt,
  });

  if (!existing) {
    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "NDR_RECEIVED",
      description: `NDR received (${event.reason_code}) - Attempt #${event.attempt_no ?? 1}.`,
      metadata: {
        ndrId: event.ndr_id,
        reasonCode: event.reason_code,
        courierRemark: event.courier_remark ?? null,
        source,
      },
    });
  }

  return { shipment, created: !existing };
}

/**
 * Fast, idempotent batch ingestion for paginated TMS polling.
 * Uses batched Postgres writes when DATABASE_URL is configured (4 queries total per 50-row page
 * instead of ~200 sequential round-trips), falling back to ingestNdrEvent in unit tests.
 * Never duplicates shipments or NDR_RECEIVED timeline events across repeated polls.
 */
export async function ingestNdrEventsBatch(
  repo: Repository,
  events: TmsNdrEvent[],
  source: "tms_sync" | "pilot_import" | "eval_api" | "webhook" = "tms_sync"
): Promise<{ created: number; skippedOrUpdated: number }> {
  if (events.length === 0) return { created: 0, skippedOrUpdated: 0 };

  if (!process.env.DATABASE_URL) {
    let created = 0;
    for (const evt of events) {
      const res = await ingestNdrEvent(repo, evt, source);
      if (res.created) created += 1;
    }
    return { created, skippedOrUpdated: events.length - created };
  }

  const prisma = getPrismaClient();

  // Deduplicate incoming batch by AWB keeping the last occurrence.
  const deduped = [...new Map(events.map((e) => [e.awb, e])).values()];
  const brandNames = [...new Set(deduped.map((e) => (e.brand || "Dellivery Partner").trim()))];

  // 1. Ensure all brands exist and build lookup map in 2 queries max.
  await prisma.brand.createMany({
    data: brandNames.map((brandName) => ({ brandName })),
    skipDuplicates: true,
  });
  const brands = await prisma.brand.findMany({ where: { brandName: { in: brandNames } } });
  const brandMap = new Map(brands.map((b) => [b.brandName, b.id]));

  // 2. Identify which AWBs are already persisted so we only insert NDR_RECEIVED for new ones.
  const awbs = deduped.map((e) => e.awb);
  const existingRows = await prisma.shipment.findMany({
    where: { awb: { in: awbs } },
    select: { awb: true },
  });
  const existingAwbs = new Set(existingRows.map((r) => r.awb));
  const newEvents = deduped.filter((e) => !existingAwbs.has(e.awb));

  if (newEvents.length === 0) {
    return { created: 0, skippedOrUpdated: deduped.length };
  }

  // 3. Batch insert new shipments with masked phone numbers (skipDuplicates guarantees idempotency).
  await prisma.shipment.createMany({
    data: newEvents.map((evt) => {
      const attemptedAt = evt.attempted_at ? new Date(evt.attempted_at) : new Date();
      const validAttemptedAt = Number.isNaN(attemptedAt.getTime()) ? new Date() : attemptedAt;
      return {
        awb: evt.awb,
        ndrId: evt.ndr_id ?? null,
        orderId: deriveOrderId(evt.ndr_id, evt.awb),
        customerName: evt.customer?.name || "Customer",
        maskedPhone: maskPhoneNumber(evt.customer?.phone),
        deliveryAddress: evt.address?.line1 || "Not provided",
        landmark: evt.address?.landmark ?? null,
        pincode: evt.address?.pincode || "",
        city: evt.address?.city || "",
        brandId: brandMap.get((evt.brand || "Dellivery Partner").trim())!,
        ndrReason: evt.reason_code || "OTHER",
        courierRemark: evt.courier_remark ?? null,
        deliveryStatus: evt.status === "closed" ? "RESOLVED" : "NDR",
        attemptCount: evt.attempt_no ?? 1,
        paymentMode: evt.payment_mode || "COD",
        codAmount: evt.cod_amount ?? 0,
        preferredLanguage: evt.customer?.preferred_language ?? null,
        items: evt.items ? (evt.items as unknown as object[]) : undefined,
        source,
        attemptedAt: validAttemptedAt,
      };
    }),
    skipDuplicates: true,
  });

  // 4. Look up created shipment IDs and insert exactly one NDR_RECEIVED event per newly created shipment.
  const createdRows = await prisma.shipment.findMany({
    where: { awb: { in: newEvents.map((e) => e.awb) } },
    select: { id: true, awb: true },
  });
  const idByAwb = new Map(createdRows.map((r) => [r.awb, r.id]));
  const existingEvtRows = await prisma.shipmentEvent.findMany({
    where: { shipmentId: { in: createdRows.map((r) => r.id) }, eventType: "NDR_RECEIVED" },
    select: { shipmentId: true },
  });
  const shipmentsWithNdrEvt = new Set(existingEvtRows.map((r) => r.shipmentId));

  const eventsToInsert = newEvents
    .map((evt) => {
      const shipmentId = idByAwb.get(evt.awb);
      if (!shipmentId || shipmentsWithNdrEvt.has(shipmentId)) return null;
      const attemptedAt = evt.attempted_at ? new Date(evt.attempted_at) : new Date();
      const validAttemptedAt = Number.isNaN(attemptedAt.getTime()) ? new Date() : attemptedAt;
      return {
        shipmentId,
        eventType: "NDR_RECEIVED",
        description: `NDR received (${evt.reason_code}) - Attempt #${evt.attempt_no ?? 1}.`,
        metadata: {
          ndrId: evt.ndr_id,
          reasonCode: evt.reason_code,
          courierRemark: evt.courier_remark ?? null,
          source,
        },
        createdAt: validAttemptedAt,
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  if (eventsToInsert.length > 0) {
    await prisma.shipmentEvent.createMany({ data: eventsToInsert, skipDuplicates: true });
  }

  return {
    created: createdRows.length,
    skippedOrUpdated: deduped.length - createdRows.length,
  };
}
