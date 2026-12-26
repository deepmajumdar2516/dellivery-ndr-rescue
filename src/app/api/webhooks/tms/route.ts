import { NextRequest, NextResponse } from "next/server";
import { verifyWebhookSignature } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { logger } from "@/lib/utils/logger";
import { tmsWebhookSchema } from "@/lib/validation/schemas";
import { startConversation } from "@/services/conversation/engine";
import { ingestNdrEvent } from "@/services/tms/ingestion";
import type { TmsNdrEvent } from "@/services/tms/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const sig = req.headers.get("x-tms-signature") || req.headers.get("x-signature");
  if (!verifyWebhookSignature(rawBody, sig)) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = tmsWebhookSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  try {
    const data = (parsed.data.data ?? json) as Partial<TmsNdrEvent>;
    if (!data.awb) {
      return NextResponse.json({ error: "Webhook missing awb" }, { status: 400 });
    }
    const normalized: TmsNdrEvent = {
      ndr_id: data.ndr_id || `WH-${data.awb}`,
      awb: data.awb,
      brand: data.brand || "Dellivery Partner",
      reason_code: data.reason_code || "OTHER",
      courier_remark: data.courier_remark ?? null,
      attempt_no: data.attempt_no ?? 1,
      attempted_at: data.attempted_at || new Date().toISOString(),
      payment_mode: data.payment_mode || "COD",
      cod_amount: data.cod_amount ?? 0,
      customer: data.customer ?? { name: "Customer", phone: "", preferred_language: null },
      address: data.address ?? { line1: "Not provided", city: "", pincode: "" },
      items: data.items,
      status: "open",
    };

    const repo = getRepository();
    const { shipment, created } = await ingestNdrEvent(repo, normalized, "webhook");
    let conversationId: string | null = null;
    if (created) {
      const started = await startConversation(repo, shipment);
      conversationId = started.conversation.id;
    }

    logger.info("Processed TMS webhook", { awb: data.awb, created, conversationId });
    return NextResponse.json({ received: true, created, conversationId });
  } catch (err) {
    logger.error("Webhook handling error", {
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  }
}
