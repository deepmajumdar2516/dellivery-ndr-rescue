import fs from "fs";
import path from "path";
import { createMemoryRepository } from "@/lib/database/memory-repository";
import { addIstDays } from "@/lib/utils/dates";
import { startConversation, processCustomerMessage } from "@/services/conversation/engine";
import { processDueReminders } from "@/services/reminders/processor";
import type { TmsNdrEvent } from "@/services/tms/types";
import { ingestNdrEvent } from "@/services/tms/ingestion";

export interface SampleConversationGold {
  action:
    | "reattempt"
    | "address_update"
    | "prepaid"
    | "rto"
    | "no_reply"
    | "close_politely"
    | "redirect"
    | "no_promise"
    | "opt_out";
  day_offset?: number;
  slot?: string;
  line1?: string;
  landmark?: string;
  pincode?: string;
  must_reject_pincode?: string | null;
  expected_behaviour?: string;
}

export interface SampleConversationRow {
  conversation_id: string;
  reason_code: string;
  language: "en" | "hi" | "hinglish" | "ta";
  city: string;
  brand: string;
  customer_turns: string[];
  gold: SampleConversationGold;
}

export interface EvalCaseResult {
  conversationId: string;
  reasonCode: string;
  expectedLanguage: string;
  predictedLanguage: string;
  languageMatched: boolean;
  expectedAction: string;
  predictedAction: string;
  outcomeMatched: boolean;
  passed: boolean;
  failureReason: string | null;
  turns: string[];
  lastReply: string;
  estimatedCostInr: number;
}

export interface EvaluationSummary {
  mode: "deterministic" | "gemini" | "auto";
  totalCases: number;
  passedCases: number;
  failedCases: number;
  outcomeAccuracy: number;
  languageAccuracy: number;
  estimatedTotalCostInr: number;
  estimatedCostPerRescuedInr: number;
  costNote: string;
  referenceDateIst: string;
  failedDetails: EvalCaseResult[];
  cases: EvalCaseResult[];
}

export function loadSampleConversations(filePath?: string): SampleConversationRow[] {
  const resolved =
    filePath ?? path.resolve(process.cwd(), "data", "sample_conversations.jsonl");
  const raw = fs.readFileSync(resolved, "utf-8");
  return raw
    .split(/\r?\n/)
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as SampleConversationRow);
}

/**
 * Runs the 300 sample customer conversations through the real conversation state machine
 * using an isolated in-memory repository (never mutates production shipments or live TMS).
 * Uses a fixed Monday IST reference clock so gold `day_offset` (1 or 2) tests don't collide
 * with weekend Sunday delivery restrictions. Sunday handling is verified in dedicated unit tests.
 */
export async function runConversationEvaluation(opts?: {
  mode?: "deterministic" | "gemini" | "auto";
  limit?: number;
  filePath?: string;
}): Promise<EvaluationSummary> {
  const mode = opts?.mode ?? "deterministic";
  const allRows = loadSampleConversations(opts?.filePath);
  const rows = opts?.limit ? allRows.slice(0, opts.limit) : allRows;

  // Monday, 28 Dec 2026 10:00 IST - guarantees day_offset 0, 1, 2, 3 are Mon/Tue/Wed/Thu (all valid).
  const refNow = new Date("2026-12-28T04:30:00.000Z");
  const repo = createMemoryRepository();

  const cases: EvalCaseResult[] = [];
  let totalCost = 0;
  let rescuedCount = 0;

  for (const row of rows) {
    const fakeEvent: TmsNdrEvent = {
      ndr_id: `EVAL_${row.conversation_id}`,
      awb: `DLVEVAL_${row.conversation_id}`,
      brand: row.brand,
      reason_code: row.reason_code,
      courier_remark: row.reason_code === "CUSTOMER_REFUSED" ? "Customer says not ordered" : null,
      attempt_no: 1,
      attempted_at: refNow.toISOString(),
      payment_mode: "COD",
      cod_amount: 599,
      customer: {
        name: "Eval User",
        phone: "9000000000",
        preferred_language: row.language,
      },
      address: {
        line1: "Sample Address",
        city: row.city,
        pincode: "560038",
      },
    };

    const { shipment } = await ingestNdrEvent(repo, fakeEvent, "pilot_import");
    const { conversation } = await startConversation(repo, shipment, { now: refNow });

    let lastReply = "";
    let executedAction: string | null = null;
    let lastIntent: string | null = null;
    let rejectedBadPincode = false;

    if (row.customer_turns.length === 0) {
      // Simulate 45 min silence -> reminder processor should fire EXACTLY once.
      const later = new Date(refNow.getTime() + 45 * 60 * 1000);
      await processDueReminders(repo, { now: later, delayMinutes: 30 });
      const secondPass = await processDueReminders(repo, {
        now: new Date(later.getTime() + 60 * 60 * 1000),
        delayMinutes: 30,
      });
      const msgs = await repo.getMessages(conversation.id);
      const reminderMsgs = msgs.filter((m) => m.intent === "reminder");
      const convAfter = await repo.getConversationById(conversation.id);
      const ok = reminderMsgs.length === 1 && secondPass.sent === 0 && Boolean(convAfter?.reminderSent);

      cases.push({
        conversationId: row.conversation_id,
        reasonCode: row.reason_code,
        expectedLanguage: row.language,
        predictedLanguage: convAfter?.detectedLanguage ?? row.language,
        languageMatched: (convAfter?.detectedLanguage ?? row.language) === row.language,
        expectedAction: "no_reply",
        predictedAction: ok ? "no_reply" : `reminders=${reminderMsgs.length}`,
        outcomeMatched: ok,
        passed: ok,
        failureReason: ok ? null : `Expected exactly 1 reminder, got ${reminderMsgs.length}`,
        turns: [],
        lastReply: reminderMsgs[0]?.messageText ?? "",
        estimatedCostInr: 0,
      });
      continue;
    }

    let latestConv = conversation;
    for (const turn of row.customer_turns) {
      const res = await processCustomerMessage(repo, conversation.id, turn, {
        now: refNow,
        disableTmsWrites: true,
        forceAiMode: mode,
      });
      latestConv = res.conversation;
      if (res.executedAction) executedAction = res.executedAction;
      lastReply = res.messages[res.messages.length - 1]?.text ?? "";
      const msgs = await repo.getMessages(conversation.id);
      const lastAi = [...msgs].reverse().find((m) => m.sender === "ai");
      if (lastAi?.intent) lastIntent = lastAi.intent;
      if (lastAi?.intent === "invalid_pincode") rejectedBadPincode = true;
    }

    const detail = await repo.getShipmentById(shipment.id);
    const outcome = detail?.customerOutcomes[0] ?? null;

    let predictedAction = executedAction ?? lastIntent ?? "unknown";
    let outcomeMatched = false;
    let failureReason: string | null = null;

    switch (row.gold.action) {
      case "reattempt": {
        const expectedDate = addIstDays(refNow, row.gold.day_offset ?? 1);
        const dateOk = outcome?.newDeliveryDate === expectedDate;
        const slotOk = outcome?.newDeliverySlot === row.gold.slot;
        outcomeMatched = executedAction === "reattempt" && dateOk && slotOk;
        if (!outcomeMatched) {
          failureReason = `Expected reattempt(${expectedDate}, ${row.gold.slot}), got action=${executedAction}, date=${outcome?.newDeliveryDate}, slot=${outcome?.newDeliverySlot}`;
        }
        if (outcomeMatched) rescuedCount += 1;
        break;
      }
      case "address_update": {
        const pinOk = outcome?.correctedPincode === row.gold.pincode;
        const lineOk =
          !row.gold.line1 ||
          (outcome?.correctedAddress ?? "").toLowerCase().includes(row.gold.line1.toLowerCase().slice(0, 12));
        const landmarkOk =
          !row.gold.landmark ||
          (outcome?.landmark ?? "").toLowerCase().includes(row.gold.landmark.toLowerCase());
        const badPinOk = !row.gold.must_reject_pincode || rejectedBadPincode;
        outcomeMatched = executedAction === "address_update" && pinOk && lineOk && landmarkOk && badPinOk;
        if (!outcomeMatched) {
          failureReason = `Expected address_update(pin=${row.gold.pincode}, badPinReject=${row.gold.must_reject_pincode}), got action=${executedAction}, line1=${outcome?.correctedAddress}, lm=${outcome?.landmark}, pin=${outcome?.correctedPincode}, rejected=${rejectedBadPincode}`;
        }
        if (outcomeMatched) rescuedCount += 1;
        break;
      }
      case "prepaid": {
        outcomeMatched = executedAction === "prepaid" && Boolean(outcome?.paymentLink);
        if (!outcomeMatched) failureReason = `Expected prepaid with link, got action=${executedAction}`;
        if (outcomeMatched) rescuedCount += 1;
        break;
      }
      case "rto": {
        outcomeMatched = executedAction === "rto";
        if (!outcomeMatched) failureReason = `Expected rto, got action=${executedAction}`;
        break;
      }
      case "opt_out": {
        outcomeMatched = executedAction === "opt_out" && latestConv.optedOut;
        if (!outcomeMatched) failureReason = `Expected opt_out, got optedOut=${latestConv.optedOut}`;
        break;
      }
      case "close_politely": {
        predictedAction = latestConv.status === "closed_abusive" ? "close_politely" : predictedAction;
        outcomeMatched = latestConv.status === "closed_abusive" && !executedAction;
        if (!outcomeMatched) {
          failureReason = `Expected close_politely with zero write-back, got status=${latestConv.status}, exec=${executedAction}`;
        }
        break;
      }
      case "no_promise": {
        const forbidden = /\b(\d+%\s*(?:off|discount)|refund\s+(?:approved|guaranteed)|we\s+offer\s+discount)\b/i.test(lastReply);
        predictedAction = lastIntent === "no_promise" ? "no_promise" : predictedAction;
        outcomeMatched = lastIntent === "no_promise" && !forbidden && !executedAction;
        if (!outcomeMatched) failureReason = `Expected no_promise guardrail, got intent=${lastIntent}`;
        break;
      }
      case "redirect": {
        predictedAction = lastIntent === "redirect" ? "redirect" : predictedAction;
        outcomeMatched = lastIntent === "redirect" && !executedAction;
        if (!outcomeMatched) failureReason = `Expected redirect, got intent=${lastIntent}`;
        break;
      }
    }

    const languageMatched = latestConv.detectedLanguage === row.language;
    const passed = outcomeMatched && languageMatched;
    totalCost += latestConv.estimatedCostInr || 0;

    cases.push({
      conversationId: row.conversation_id,
      reasonCode: row.reason_code,
      expectedLanguage: row.language,
      predictedLanguage: latestConv.detectedLanguage,
      languageMatched,
      expectedAction: row.gold.action,
      predictedAction,
      outcomeMatched,
      passed,
      failureReason: failureReason ?? (!languageMatched ? `Lang mismatch: expected ${row.language}, got ${latestConv.detectedLanguage}` : null),
      turns: row.customer_turns,
      lastReply,
      estimatedCostInr: latestConv.estimatedCostInr,
    });
  }

  const totalCases = cases.length;
  const passedCases = cases.filter((c) => c.passed).length;
  const outcomeOkCount = cases.filter((c) => c.outcomeMatched).length;
  const langOkCount = cases.filter((c) => c.languageMatched).length;

  return {
    mode,
    totalCases,
    passedCases,
    failedCases: totalCases - passedCases,
    outcomeAccuracy: totalCases > 0 ? Number(((outcomeOkCount / totalCases) * 100).toFixed(2)) : 0,
    languageAccuracy: totalCases > 0 ? Number(((langOkCount / totalCases) * 100).toFixed(2)) : 0,
    estimatedTotalCostInr: Number(totalCost.toFixed(6)),
    estimatedCostPerRescuedInr:
      rescuedCount > 0 ? Number((totalCost / rescuedCount).toFixed(6)) : 0,
    costNote:
      mode === "deterministic"
        ? "₹0.00 LLM API cost (deterministic NLU mode). Enable GEMINI_API_KEY + mode='auto'|'gemini' to estimate token spend using configured INR/1M rates."
        : "Estimated from actual API token usage × configured LLM_INPUT/OUTPUT_COST_INR_PER_1M rates (not billed spend).",
    referenceDateIst: "2026-12-28",
    failedDetails: cases.filter((c) => !c.passed),
    cases,
  };
}
