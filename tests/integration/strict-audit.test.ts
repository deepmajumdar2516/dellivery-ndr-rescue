import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import { createMemoryRepository } from "@/lib/database/memory-repository";
import { enforceOutboundSafety } from "@/services/ai/safety";
import { computeAnalytics } from "@/services/analytics/metrics";
import { processCustomerMessage, startConversation } from "@/services/conversation/engine";
import { ingestNdrEvent } from "@/services/tms/ingestion";
import type { TmsClient } from "@/services/tms/client";
import type { TmsNdrEvent } from "@/services/tms/types";

const MON_IST = new Date("2026-12-28T04:30:00.000Z");

function makeEvent(overrides?: Partial<TmsNdrEvent>): TmsNdrEvent {
  return {
    ndr_id: `NDR_${Math.random().toString(36).slice(2, 8)}`,
    awb: `DLV_${Math.random().toString(36).slice(2, 8)}`,
    brand: "Wakefit",
    reason_code: "CUSTOMER_NOT_REACHABLE",
    courier_remark: "Phone switched off, no answer at door",
    attempt_no: 1,
    attempted_at: MON_IST.toISOString(),
    payment_mode: "COD",
    cod_amount: 599,
    customer: { name: "Audit User", phone: "9876543210", preferred_language: "en" },
    address: { line1: "12 MG Road", city: "Bengaluru", pincode: "560038" },
    ...overrides,
  };
}

describe("Strict Engineering Audit (M1 through M6)", () => {
  it("M1: docs/discovery.md exists, stays within 2 pages, and covers required sections", () => {
    const file = path.resolve(process.cwd(), "docs", "discovery.md");
    expect(fs.existsSync(file)).toBe(true);
    const content = fs.readFileSync(file, "utf-8");
    const words = content.trim().split(/\s+/).length;
    expect(words).toBeLessThanOrEqual(1100); // ~2 printed pages max
    for (const heading of ["Users", "Today's Process", "Success Metrics", "Scope", "Non-Scope", "Risks"]) {
      expect(content).toContain(heading);
    }
    expect(content).not.toContain("\u2014"); // zero em dashes
  });

  it("M3: handles all 5 pilot NDR reasons + generic OTHER reason with relevant outreach", async () => {
    const repo = createMemoryRepository();
    const reasons = [
      "CUSTOMER_NOT_REACHABLE",
      "ADDRESS_ISSUE",
      "FUTURE_DELIVERY_REQUESTED",
      "CUSTOMER_REFUSED",
      "COD_NOT_READY",
      "GATE_LOCKED",
    ];
    for (const reason of reasons) {
      const { shipment } = await ingestNdrEvent(repo, makeEvent({ reason_code: reason }));
      const { initialMessage } = await startConversation(repo, shipment, { now: MON_IST });
      expect(initialMessage.length).toBeGreaterThan(20);
      if (reason === "GATE_LOCKED") {
        expect(initialMessage.toLowerCase()).toContain("gate locked");
      }
    }
  });

  it("M3: collects incomplete address responses across turns without inventing missing fields", async () => {
    const repo = createMemoryRepository();
    const tms = {
      checkPincodeServiceability: vi.fn(async (pin: string) => ({
        pincode: pin,
        valid: true,
        serviceable: true,
      })),
      updateAddress: vi.fn(async (awb: string, payload) => ({
        awb,
        status: "NDR",
        address: payload,
      })),
      getShipment: vi.fn(),
    } as unknown as TmsClient;

    const { shipment } = await ingestNdrEvent(repo, makeEvent({ reason_code: "ADDRESS_ISSUE" }));
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    // Only street address provided -> must ask for landmark and pincode (never invent them!)
    const r1 = await processCustomerMessage(repo, conversation.id, "Flat 101, Lake View Apartments", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r1.conversation.currentStep).toBe("collecting_pincode");
    expect(r1.messages[0].text.toLowerCase()).toContain("landmark");
    expect(r1.messages[0].text.toLowerCase()).toContain("pincode");
    expect(tms.updateAddress).not.toHaveBeenCalled();

    // Provide landmark + pincode
    const r2 = await processCustomerMessage(repo, conversation.id, "near Metro Station, pincode 560038", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r2.conversation.currentStep).toBe("awaiting_confirmation");
    expect(r2.messages[0].text).toContain("Metro Station");
    expect(r2.messages[0].text).toContain("560038");
  });

  it("M3: handles pincode API outage honestly as unverified (never claims serviceable)", async () => {
    const repo = createMemoryRepository();
    const tms = {
      checkPincodeServiceability: vi.fn(async () => {
        throw new Error("timeout");
      }),
      getShipment: vi.fn(),
    } as unknown as TmsClient;

    const { shipment } = await ingestNdrEvent(repo, makeEvent({ reason_code: "ADDRESS_ISSUE" }));
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    const r1 = await processCustomerMessage(
      repo,
      conversation.id,
      "House 12, Sector 9, near City Park, pincode 560038",
      { tmsClient: tms, now: MON_IST }
    );
    expect(r1.conversation.currentStep).toBe("awaiting_confirmation");
    expect(r1.messages[0].text.toLowerCase()).toContain("could not be verified");
  });

  it("M4: persists chronological shipment timeline from NDR ingestion through reschedule", async () => {
    const repo = createMemoryRepository();
    const tms = {
      getShipment: vi.fn(),
      scheduleReattempt: vi.fn(async (awb: string, p) => ({
        awb,
        status: "REATTEMPT_SCHEDULED",
        next_attempt: { date: p.date, slot: p.slot },
      })),
    } as unknown as TmsClient;

    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });
    await processCustomerMessage(repo, conversation.id, "Tomorrow afternoon please", {
      tmsClient: tms,
      now: MON_IST,
    });
    await processCustomerMessage(repo, conversation.id, "Yes, correct", {
      tmsClient: tms,
      now: MON_IST,
    });

    const events = await repo.getShipmentEvents(shipment.id);
    const types = events.map((e) => e.eventType);
    expect(types).toContain("NDR_RECEIVED");
    expect(types).toContain("CONVERSATION_INITIATED");
    expect(types).toContain("INITIAL_MESSAGE_SENT");
    expect(types).toContain("CUSTOMER_REPLIED");
    expect(types).toContain("DELIVERY_SLOT_COLLECTED");
    expect(types).toContain("CUSTOMER_CONFIRMED");
    expect(types).toContain("TMS_WRITE_INITIATED");
    expect(types).toContain("TMS_UPDATE_SUCCESS");
    expect(types).toContain("DELIVERY_RESCHEDULED");
  });

  it("M5: separates eval_api records from operational metrics and returns null when empty", async () => {
    const repo = createMemoryRepository();
    const empty = await computeAnalytics(repo, "operational");
    expect(empty.kpis.totalNdr).toBe(0);
    expect(empty.kpis.rescuePercentage).toBeNull();
    expect(empty.kpis.rtoPercentage).toBeNull();
    expect(empty.kpis.avgResolutionTimeMinutes).toBeNull();

    // Add 1 eval_api shipment and 1 pilot_import shipment
    const e1 = await ingestNdrEvent(repo, makeEvent({ awb: "DLV_EVAL_1" }), "eval_api");
    await repo.updateShipment(e1.shipment.id, { deliveryStatus: "REATTEMPT_SCHEDULED" });
    await ingestNdrEvent(repo, makeEvent({ awb: "DLV_PILOT_1" }), "pilot_import");

    const ops = await computeAnalytics(repo, "operational");
    expect(ops.sourceCounts.evaluationTest).toBe(1);
    expect(ops.sourceCounts.pilotDataset).toBe(1);
    expect(ops.sourceCounts.excludedEvaluationRecords).toBe(1);
    expect(ops.kpis.totalNdr).toBe(1); // Eval record strictly excluded!
    expect(ops.kpis.rescuedShipments).toBe(0);

    const all = await computeAnalytics(repo, "all");
    expect(all.kpis.totalNdr).toBe(2);
    expect(all.kpis.rescuedShipments).toBe(1);
  });

  it("M6: blocks unauthorized discount/refund promises in post-generation safety guard", () => {
    const blocked = enforceOutboundSafety("Sure! We can give you 10% discount on this order.", "en");
    expect(blocked.toLowerCase()).toContain("cannot promise");
    expect(blocked.toLowerCase()).not.toContain("10%");
    const blocked2 = enforceOutboundSafety("Your refund approved immediately.", "en");
    expect(blocked2.toLowerCase()).toContain("cannot promise");
  });
});
