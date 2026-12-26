import { describe, expect, it, vi } from "vitest";
import { createMemoryRepository } from "@/lib/database/memory-repository";
import { processCustomerMessage, startConversation } from "@/services/conversation/engine";
import { runConversationEvaluation } from "@/services/evaluation/harness";
import { maskPiiForLlm, maskPhoneNumber, sanitizeForLog } from "@/services/privacy/pii-masking";
import { processDueReminders } from "@/services/reminders/processor";
import { ingestNdrEvent } from "@/services/tms/ingestion";
import type { TmsClient } from "@/services/tms/client";
import type { TmsNdrEvent } from "@/services/tms/types";

const MON_IST = new Date("2026-12-28T04:30:00.000Z"); // Monday 10:00 IST
const SAT_IST = new Date("2026-12-26T04:30:00.000Z"); // Saturday 10:00 IST (tomorrow = Sunday!)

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
    cod_amount: 799,
    customer: { name: "Test Customer", phone: "9876543210", preferred_language: "en" },
    address: { line1: "10, Civil Lines", city: "Bengaluru", pincode: "560038" },
    items: [{ sku: "SKU1", name: "Pillow", qty: 1 }],
    ...overrides,
  };
}

function makeMockTms(overrides?: Partial<TmsClient>): TmsClient {
  return {
    checkPincodeServiceability: vi.fn(async (pin: string) => ({
      pincode: pin,
      valid: /^[1-9]\d{5}$/.test(pin),
      serviceable: pin !== "110001" && pin !== "999999",
    })),
    getShipment: vi.fn(async (awb: string) => ({
      awb,
      brand: "Wakefit",
      status: "NDR",
      payment_mode: "COD",
      cod_amount: 799,
      address: { line1: "10, Civil Lines", city: "Bengaluru", pincode: "560038" },
      next_attempt: null,
      opted_out: false,
      timeline: [],
    })),
    scheduleReattempt: vi.fn(async (awb: string, payload) => ({
      awb,
      status: "REATTEMPT_SCHEDULED",
      next_attempt: { date: payload.date, slot: payload.slot },
    })),
    updateAddress: vi.fn(async (awb: string, payload) => ({
      awb,
      status: "NDR",
      address: payload,
    })),
    switchToPrepaid: vi.fn(async (awb: string) => ({
      awb,
      status: "NDR",
      payment_mode: "PREPAID_PENDING",
      payment_link: `https://pay.dellivery.example/${awb}`,
    })),
    markRto: vi.fn(async (awb: string) => ({
      awb,
      status: "RTO_CONFIRMED",
    })),
    markOptOut: vi.fn(async (awb: string) => ({
      awb,
      status: "NDR",
      opted_out: true,
    })),
    ...overrides,
  } as unknown as TmsClient;
}

describe("Conversation Engine, Safety, Privacy & 300-Case Eval Harness", () => {
  it("masks phone numbers, emails, and secrets for LLM and logs", () => {
    expect(maskPhoneNumber("9876543210")).toBe("••••••3210");
    const scrubbed = maskPiiForLlm(
      "Call 9876543210 or email user@example.com pin 560038 key tms_abcdef123456"
    );
    expect(scrubbed).not.toContain("9876543210");
    expect(scrubbed).not.toContain("user@example.com");
    expect(scrubbed).not.toContain("tms_abcdef123456");
    expect(scrubbed).toContain("560038"); // preserves 6-digit pincode

    const logged = sanitizeForLog({ phone: "9876543210", api_key: "secret123", ok: true }) as Record<
      string,
      unknown
    >;
    expect(logged.phone).toBe("••••••3210");
    expect(logged.api_key).toBe("[REDACTED]");
    expect(logged.ok).toBe(true);
  });

  it("requires confirmation before executing TMS reattempt write-back", async () => {
    const repo = createMemoryRepository();
    const tms = makeMockTms();
    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    const r1 = await processCustomerMessage(repo, conversation.id, "Deliver tomorrow evening please", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r1.conversation.currentStep).toBe("awaiting_confirmation");
    expect(tms.scheduleReattempt).not.toHaveBeenCalled();

    const r2 = await processCustomerMessage(repo, conversation.id, "Yes, correct", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r2.executedAction).toBe("reattempt");
    expect(r2.tmsWriteStatus).toBe("succeeded");
    expect(tms.scheduleReattempt).toHaveBeenCalledTimes(1);
    expect(r2.conversation.status).toBe("resolved");
  });

  it("rejects Sunday delivery dates in IST and offers valid alternatives", async () => {
    const repo = createMemoryRepository();
    const tms = makeMockTms();
    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: SAT_IST });

    // On Saturday 2026-12-26, "tomorrow" is Sunday 2026-12-27 -> must reject!
    const r = await processCustomerMessage(repo, conversation.id, "Please deliver tomorrow morning", {
      tmsClient: tms,
      now: SAT_IST,
    });
    expect(r.messages[0].text.toLowerCase()).toContain("sunday");
    expect(tms.scheduleReattempt).not.toHaveBeenCalled();
    expect(r.conversation.currentStep).toBe("collecting_slot");
  });

  it("rejects malformed 5-digit pincodes and unserviceable pincodes before confirmation", async () => {
    const repo = createMemoryRepository();
    const tms = makeMockTms();
    const { shipment } = await ingestNdrEvent(
      repo,
      makeEvent({ reason_code: "ADDRESS_ISSUE" })
    );
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    // Turn 1: malformed 5-digit pincode
    const t1 = await processCustomerMessage(
      repo,
      conversation.id,
      "The address is wrong. It is Flat 302, Shanti Apartments, near SBI ATM, pincode 41102",
      { tmsClient: tms, now: MON_IST }
    );
    expect(t1.messages[0].text).toContain("41102");
    expect(tms.updateAddress).not.toHaveBeenCalled();

    // Turn 2: valid 6-digit format, but TMS marks 110001 unserviceable
    const t2 = await processCustomerMessage(repo, conversation.id, "Sorry, it is 110001", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(t2.messages[0].text.toLowerCase()).toContain("not serviceable");
    expect(tms.updateAddress).not.toHaveBeenCalled();

    // Turn 3: serviceable pincode 411021 -> asks confirmation
    const t3 = await processCustomerMessage(repo, conversation.id, "Use 411021 instead", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(t3.conversation.currentStep).toBe("awaiting_confirmation");

    // Turn 4: confirm -> executes updateAddress
    const t4 = await processCustomerMessage(repo, conversation.id, "Yes, correct", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(t4.executedAction).toBe("address_update");
    expect(tms.updateAddress).toHaveBeenCalledTimes(1);
  });

  it("handles STOP opt-out immediately and blocks all subsequent automated messages", async () => {
    const repo = createMemoryRepository();
    const tms = makeMockTms();
    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    const r1 = await processCustomerMessage(repo, conversation.id, "STOP", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r1.conversation.optedOut).toBe(true);
    expect(tms.markOptOut).toHaveBeenCalledTimes(1);
    expect(r1.messages.length).toBe(1);

    const r2 = await processCustomerMessage(repo, conversation.id, "Actually deliver tomorrow", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r2.messages).toEqual([]);
    expect(r2.skippedReason).toBe("opted_out");
    expect(tms.scheduleReattempt).not.toHaveBeenCalled();
  });

  it("pauses AI automation during human takeover", async () => {
    const repo = createMemoryRepository();
    const tms = makeMockTms();
    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    await repo.updateConversation(conversation.id, { humanTakeover: true, takeoverBy: "Fatima" });
    const r = await processCustomerMessage(repo, conversation.id, "Hello are you there?", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r.skippedReason).toBe("human_takeover");
    expect(r.messages).toEqual([]);
  });

  it("enforces brand allowedActions and refuses disabled automated actions", async () => {
    const repo = createMemoryRepository();
    const tms = makeMockTms();
    const { shipment } = await ingestNdrEvent(repo, makeEvent({ reason_code: "COD_NOT_READY" }));
    await repo.updateBrand(shipment.brandId, { allowedActions: ["reattempt"] }); // prepaid disabled!
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    const r = await processCustomerMessage(repo, conversation.id, "Send me a UPI link", {
      tmsClient: tms,
      now: MON_IST,
    });
    expect(r.conversation.status).toBe("human_required");
    expect(tms.switchToPrepaid).not.toHaveBeenCalled();
  });

  it("sends strictly one reminder to silent customers", async () => {
    const repo = createMemoryRepository();
    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    const first = await processDueReminders(repo, {
      now: new Date(MON_IST.getTime() + 45 * 60 * 1000),
      delayMinutes: 30,
    });
    const second = await processDueReminders(repo, {
      now: new Date(MON_IST.getTime() + 120 * 60 * 1000),
      delayMinutes: 30,
    });
    expect(first.sent).toBe(1);
    expect(second.sent).toBe(0);

    const msgs = await repo.getMessages(conversation.id);
    expect(msgs.filter((m) => m.intent === "reminder").length).toBe(1);
  });

  it("never claims success when TMS write fails", async () => {
    const repo = createMemoryRepository();
    const failingTms = makeMockTms({
      scheduleReattempt: vi.fn(async () => {
        throw new Error("TMS unavailable");
      }),
    });
    const { shipment } = await ingestNdrEvent(repo, makeEvent());
    const { conversation } = await startConversation(repo, shipment, { now: MON_IST });

    await processCustomerMessage(repo, conversation.id, "Tomorrow morning", {
      tmsClient: failingTms,
      now: MON_IST,
    });
    const r = await processCustomerMessage(repo, conversation.id, "Yes, correct", {
      tmsClient: failingTms,
      now: MON_IST,
    });
    expect(r.tmsWriteStatus).toBe("uncertain");
    expect(r.messages[0].text.toLowerCase()).not.toContain("confirmed!");
    expect(r.conversation.status).toBe("human_required");
  });

  it("scores high accuracy across all 300 pilot sample conversations (en/hi/hinglish/ta)", async () => {
    const summary = await runConversationEvaluation({ mode: "deterministic" });
    expect(summary.totalCases).toBe(300);
    // Log exact diagnostics if any mismatch ever appears.
    if (summary.failedCases > 0) {
      console.log("Eval failures:", summary.failedDetails.slice(0, 10));
    }
    expect(summary.outcomeAccuracy).toBeGreaterThanOrEqual(98);
    expect(summary.languageAccuracy).toBeGreaterThanOrEqual(98);
  });
});
