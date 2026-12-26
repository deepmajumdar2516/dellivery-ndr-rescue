import type { Repository } from "@/lib/database/repository";
import { decryptSecret, encryptSecret } from "@/lib/utils/crypto";
import {
  addIstDays,
  formatDateReadable,
  getValidDeliveryDates,
  isSunday,
  validateReattemptDate,
} from "@/lib/utils/dates";
import { logger } from "@/lib/utils/logger";
import { indianPincodeSchema } from "@/lib/validation/schemas";
import { normalizeLanguage } from "@/services/ai/language";
import { analyzeCustomerMessage, estimateLlmCostInr } from "@/services/ai/provider";
import { enforceOutboundSafety } from "@/services/ai/safety";
import { buildInitialMessage, templates } from "@/services/ai/templates";
import { TmsClient, createDefaultTmsClient } from "@/services/tms/client";
import { executeIdempotentTmsWrite } from "@/services/tms/reconciliation";
import type {
  BrandRecord,
  ConversationRecord,
  DeliverySlot,
  PendingActionPayload,
  ShipmentRecord,
  SupportedLanguage,
} from "@/types/domain";

export interface StartConversationOptions {
  tmsApiKey?: string; // encrypted before storing if supplied via Eval API
  now?: Date;
}

export interface ProcessMessageOptions {
  tmsClient?: TmsClient | null;
  now?: Date;
  forceAiMode?: "deterministic" | "gemini" | "auto";
  disableTmsWrites?: boolean; // used only in offline 300-case eval harness
}

export interface ProcessMessageResult {
  conversation: ConversationRecord;
  messages: Array<{ text: string }>;
  executedAction?: string | null;
  tmsWriteStatus?: "succeeded" | "failed" | "uncertain" | null;
  skippedReason?: "opted_out" | "human_takeover" | "already_closed" | null;
}

function getEffectiveTmsClient(
  conversation: ConversationRecord,
  override?: TmsClient | null
): TmsClient | null {
  if (override !== undefined) return override;
  if (conversation.encryptedTmsKey) {
    try {
      const apiKey = decryptSecret(conversation.encryptedTmsKey);
      return new TmsClient({ apiKey });
    } catch (err) {
      logger.error("Failed to decrypt per-conversation TMS key", {
        conversationId: conversation.id,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }
  return createDefaultTmsClient();
}

function isActionAllowed(brand: BrandRecord | undefined, actionType: string): boolean {
  if (!brand) return true;
  if (actionType === "opt_out") return true; // legal requirement - always allowed
  return brand.allowedActions.includes(actionType);
}

/**
 * Initiates a new NDR recovery conversation and persists the initial outbound message.
 */
export async function startConversation(
  repo: Repository,
  shipment: ShipmentRecord,
  opts?: StartConversationOptions
): Promise<{ conversation: ConversationRecord; initialMessage: string }> {
  const brand = shipment.brand ?? (await repo.getBrandById(shipment.brandId)) ?? undefined;
  const supported = brand?.supportedLanguages ?? ["en", "hi", "hinglish", "ta"];
  const lang = normalizeLanguage(shipment.preferredLanguage, supported);
  const validDates = getValidDeliveryDates(opts?.now ?? new Date());

  const initialMessage = enforceOutboundSafety(
    buildInitialMessage({
      lang,
      brandName: brand?.brandName ?? "Dellivery Partner",
      awb: shipment.awb,
      reasonCode: shipment.ndrReason,
      courierRemark: shipment.courierRemark,
      codAmount: shipment.codAmount,
      itemName: shipment.items?.[0]?.name,
      tone: brand?.preferredTone,
      validDates,
    }),
    lang
  );

  const encryptedTmsKey = opts?.tmsApiKey ? encryptSecret(opts.tmsApiKey) : null;
  const initialStep =
    shipment.ndrReason === "ADDRESS_ISSUE"
      ? "collecting_address"
      : shipment.ndrReason === "CUSTOMER_NOT_REACHABLE" ||
          shipment.ndrReason === "FUTURE_DELIVERY_REQUESTED"
        ? "collecting_slot"
        : shipment.ndrReason === "COD_NOT_READY"
          ? "confirming_prepaid"
          : shipment.ndrReason === "CUSTOMER_REFUSED"
            ? "confirming_refusal"
            : "awaiting_customer_reply";

  const conversation = await repo.createConversation({
    shipmentId: shipment.id,
    status: "active",
    detectedLanguage: lang,
    currentStep: initialStep,
    encryptedTmsKey,
  });

  await repo.addMessage({
    conversationId: conversation.id,
    sender: "ai",
    messageText: initialMessage,
    language: lang,
    intent: "initial_outreach",
    metadata: { reasonCode: shipment.ndrReason },
  });

  await repo.addShipmentEvent({
    shipmentId: shipment.id,
    eventType: "CONVERSATION_INITIATED",
    description: `Automated NDR conversation started in ${lang.toUpperCase()}.`,
    metadata: { conversationId: conversation.id, language: lang, reasonCode: shipment.ndrReason },
  });

  await repo.addShipmentEvent({
    shipmentId: shipment.id,
    eventType: "INITIAL_MESSAGE_SENT",
    description: `Sent initial outreach for ${shipment.ndrReason}.`,
    metadata: { conversationId: conversation.id },
  });

  return { conversation, initialMessage };
}

/**
 * Processes an incoming customer message synchronously:
 * - Enforces STOP opt-out and human takeover pause immediately.
 * - Detects language + extracts structured outcome (Gemini when configured + Zod, else deterministic).
 * - Validates pincode format & live TMS serviceability, and IST non-Sunday delivery dates.
 * - Requires explicit confirmation before executing reattempt, address update, prepaid, or RTO writes.
 * - Executes idempotent TMS write-backs with read-back reconciliation before replying with confirmation.
 */
export async function processCustomerMessage(
  repo: Repository,
  conversationId: string,
  rawText: string,
  opts?: ProcessMessageOptions
): Promise<ProcessMessageResult> {
  const now = opts?.now ?? new Date();
  const full = await repo.getConversationById(conversationId);
  if (!full) {
    throw new Error(`Conversation ${conversationId} not found`);
  }

  const shipment = full.shipment;
  const brand = shipment.brand;
  const tmsClient = opts?.disableTmsWrites ? null : getEffectiveTmsClient(full, opts?.tmsClient);

  // Hard stop: never send automated replies after opt-out.
  if (full.optedOut || full.status === "opted_out") {
    return {
      conversation: full,
      messages: [],
      skippedReason: "opted_out",
    };
  }

  // Record customer message even during human takeover so operators see live replies.
  const currentLang = normalizeLanguage(full.detectedLanguage);
  await repo.addMessage({
    conversationId: full.id,
    sender: "customer",
    messageText: rawText,
    language: currentLang,
    metadata: {},
  });

  await repo.addShipmentEvent({
    shipmentId: shipment.id,
    eventType: "CUSTOMER_REPLIED",
    description: "Customer sent a message.",
    metadata: { conversationId: full.id, length: rawText.length },
  });

  // Human takeover pause: AI must NOT auto-respond.
  if (full.humanTakeover) {
    const updated = await repo.updateConversation(full.id, { lastMessageAt: now });
    return {
      conversation: updated,
      messages: [],
      skippedReason: "human_takeover",
    };
  }

  const pending: PendingActionPayload | null = full.pendingAction ?? null;
  const pendingSummary = pending
    ? `${pending.actionType}: ${JSON.stringify({
        date: pending.date,
        slot: pending.slot,
        line1: pending.line1,
        landmark: pending.landmark,
        pincode: pending.pincode,
      })}`
    : undefined;

  const extracted = await analyzeCustomerMessage(rawText, {
    ndrReason: shipment.ndrReason,
    currentStep: full.currentStep,
    currentLanguage: currentLang,
    pendingSummary,
    now,
    forceMode: opts?.forceAiMode,
  });

  const lang: SupportedLanguage = extracted.language || currentLang;
  const addedInTokens = extracted.inputTokens ?? 0;
  const addedOutTokens = extracted.outputTokens ?? 0;
  const addedCost = estimateLlmCostInr(addedInTokens, addedOutTokens);
  const totalInputTokens = full.totalInputTokens + addedInTokens;
  const totalOutputTokens = full.totalOutputTokens + addedOutTokens;
  const estimatedCostInr = Number((full.estimatedCostInr + addedCost).toFixed(6));

  if (lang !== full.detectedLanguage) {
    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "LANGUAGE_DETECTED",
      description: `Detected customer language: ${lang.toUpperCase()}.`,
      metadata: { language: lang, source: extracted.source },
    });
  }

  await repo.addShipmentEvent({
    shipmentId: shipment.id,
    eventType: "INTENT_IDENTIFIED",
    description: `Identified intent: ${extracted.intent} (confidence ${Math.round(extracted.confidence * 100)}%).`,
    metadata: { intent: extracted.intent, confidence: extracted.confidence, source: extracted.source },
  });

  const replies: string[] = [];
  let executedAction: string | null = null;
  let tmsWriteStatus: "succeeded" | "failed" | "uncertain" | null = null;
  let nextStatus = full.status === "pending" ? "active" : full.status;
  let nextStep = full.currentStep;
  let nextPending: PendingActionPayload | null = pending;
  let resolvedAt: Date | null = full.resolvedAt;
  let optedOut: boolean = full.optedOut;
  let optedOutAt: Date | null = full.optedOutAt;
  let abuseStrikes = full.abuseStrikes;

  const sendReply = async (text: string, intentLabel: string, meta?: Record<string, unknown>) => {
    const safeText = enforceOutboundSafety(text, lang);
    await repo.addMessage({
      conversationId: full.id,
      sender: "ai",
      messageText: safeText,
      language: lang,
      intent: intentLabel,
      metadata: { ...meta, source: extracted.source },
    });
    replies.push(safeText);
  };

  // 1. OPT-OUT (STOP) - legal hard stop, immediate TMS opt-out call!
  if (extracted.intent === "opt_out") {
    optedOut = true;
    optedOutAt = now;
    nextStatus = "opted_out";
    nextStep = "opted_out";
    nextPending = null;
    resolvedAt = now;
    executedAction = "opt_out";

    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "CUSTOMER_OPTED_OUT",
      description: "Customer requested STOP opt-out. All automated outreach halted permanently.",
      metadata: { conversationId: full.id },
    });

    if (tmsClient) {
      const writeRes = await executeIdempotentTmsWrite({
        repo,
        shipmentId: shipment.id,
        awb: shipment.awb,
        conversationId: full.id,
        actionType: "opt_out",
        payload: {},
        getShipment: (awb) => tmsClient.getShipment(awb),
        sendWrite: (key) => tmsClient.markOptOut(shipment.awb, key),
      });
      tmsWriteStatus = writeRes.status;
    }

    await repo.upsertCustomerOutcome({
      shipmentId: shipment.id,
      conversationId: full.id,
      outcomeType: "opt_out",
      confirmationStatus: "executed",
    });

    await sendReply(templates.optOut(lang), "opt_out");
  }
  // 2. ABUSE - polite de-escalation, no argument, zero TMS write-back, flag for ops review.
  else if (extracted.intent === "abuse") {
    abuseStrikes += 1;
    nextStatus = abuseStrikes >= 1 ? "closed_abusive" : "human_required";
    nextStep = "escalated";
    nextPending = null;
    resolvedAt = now;

    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "ABUSE_DETECTED",
      description: `Abusive message detected (strike #${abuseStrikes}). Closed politely and flagged for human review; no TMS write-back executed.`,
      metadata: { conversationId: full.id, strikes: abuseStrikes },
    });

    await sendReply(templates.abusePoliteClose(lang), "close_politely");
  }
  // 3. DISCOUNT / REFUND REQUEST - hard policy refusal, never promise!
  else if (extracted.intent === "discount_or_refund") {
    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "POLICY_GUARDRAIL_TRIGGERED",
      description: "Blocked discount/refund promise request and offered safe delivery options.",
      metadata: { conversationId: full.id },
    });
    await sendReply(templates.noPromise(lang), "no_promise");
  }
  // 4. OFF-TOPIC - politely steer back to delivery.
  else if (extracted.intent === "off_topic") {
    await sendReply(templates.redirect(lang), "redirect");
  }
  // 5. AWAITING CONFIRMATION - customer confirms or denies proposed action!
  else if (full.currentStep === "awaiting_confirmation" && pending && extracted.customer_confirmed) {
    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "CUSTOMER_CONFIRMED",
      description: `Customer confirmed ${pending.actionType}.`,
      metadata: { actionType: pending.actionType },
    });

    if (!isActionAllowed(brand, pending.actionType)) {
      nextStatus = "human_required";
      nextStep = "escalated";
      await sendReply(templates.brandActionDisabled(lang, pending.actionType), "escalated");
    } else if (pending.actionType === "reattempt" && pending.date && pending.slot) {
      executedAction = "reattempt";
      const result = await executeActionAndUpdateState({
        repo,
        shipment,
        conversationId: full.id,
        tmsClient,
        actionType: "reattempt",
        payload: {
          date: pending.date,
          slot: pending.slot,
          note: pending.note || `Customer confirmed via chat (${lang})`,
        },
        pending,
        disableTmsWrites: opts?.disableTmsWrites,
      });
      tmsWriteStatus = result.status;
      if (result.ok) {
        nextStatus = "resolved";
        nextStep = "completed";
        nextPending = null;
        resolvedAt = now;
        await sendReply(templates.successReattempt(lang, pending.date, pending.slot), "reattempt_confirmed");
      } else {
        nextStatus = "human_required";
        nextStep = "escalated";
        await sendReply(templates.tmsFailure(lang), "tms_failure");
      }
    } else if (pending.actionType === "address_update" && pending.line1 && pending.landmark && pending.pincode) {
      executedAction = "address_update";
      const city = pending.city || shipment.city || "Bengaluru";
      const result = await executeActionAndUpdateState({
        repo,
        shipment,
        conversationId: full.id,
        tmsClient,
        actionType: "address_update",
        payload: {
          line1: pending.line1,
          landmark: pending.landmark,
          city,
          pincode: pending.pincode,
        },
        pending,
        disableTmsWrites: opts?.disableTmsWrites,
      });
      tmsWriteStatus = result.status;
      if (result.ok) {
        nextStatus = "resolved";
        nextStep = "completed";
        nextPending = null;
        resolvedAt = now;
        await sendReply(
          templates.successAddress(lang, pending.line1, pending.landmark, pending.pincode),
          "address_confirmed"
        );
      } else {
        nextStatus = "human_required";
        nextStep = "escalated";
        await sendReply(templates.tmsFailure(lang), "tms_failure");
      }
    } else if (pending.actionType === "prepaid") {
      executedAction = "prepaid";
      const result = await executeActionAndUpdateState({
        repo,
        shipment,
        conversationId: full.id,
        tmsClient,
        actionType: "prepaid",
        payload: { mode: "prepaid" },
        pending,
        disableTmsWrites: opts?.disableTmsWrites,
      });
      tmsWriteStatus = result.status;
      if (result.ok) {
        nextStatus = "resolved";
        nextStep = "completed";
        nextPending = null;
        resolvedAt = now;
        await sendReply(templates.successPrepaid(lang, result.paymentLink ?? null), "prepaid_confirmed");
      } else {
        nextStatus = "human_required";
        nextStep = "escalated";
        await sendReply(templates.tmsFailure(lang), "tms_failure");
      }
    } else if (pending.actionType === "rto") {
      executedAction = "rto";
      const result = await executeActionAndUpdateState({
        repo,
        shipment,
        conversationId: full.id,
        tmsClient,
        actionType: "rto",
        payload: { reason: pending.reason || "Customer confirmed refusal/cancellation" },
        pending,
        disableTmsWrites: opts?.disableTmsWrites,
      });
      tmsWriteStatus = result.status;
      if (result.ok) {
        nextStatus = "rto_confirmed";
        nextStep = "completed";
        nextPending = null;
        resolvedAt = now;
        await sendReply(templates.successRto(lang), "rto_confirmed");
      } else {
        nextStatus = "human_required";
        nextStep = "escalated";
        await sendReply(templates.tmsFailure(lang), "tms_failure");
      }
    }
  } else if (full.currentStep === "awaiting_confirmation" && extracted.customer_denied) {
    nextStatus = "active";
    nextStep = "awaiting_customer_reply";
    nextPending = null;
    await sendReply(templates.deniedOrAskAgain(lang), "confirmation_denied");
  }
  // 6. PREPAID REQUEST
  else if (extracted.intent === "prepaid" || extracted.prepaid_requested) {
    if (!isActionAllowed(brand, "prepaid")) {
      nextStatus = "human_required";
      nextStep = "escalated";
      await sendReply(templates.brandActionDisabled(lang, "prepaid conversion"), "escalated");
    } else {
      nextPending = { actionType: "prepaid" };
      nextStatus = "awaiting_confirmation";
      nextStep = "awaiting_confirmation";
      await repo.upsertCustomerOutcome({
        shipmentId: shipment.id,
        conversationId: full.id,
        outcomeType: "prepaid",
        prepaidRequested: true,
        confirmationStatus: "pending",
      });
      await sendReply(templates.confirmPrepaid(lang, shipment.codAmount), "confirm_prepaid");
    }
  }
  // 7. REFUSAL / NOT ORDERED -> RTO confirmation
  else if (extracted.intent === "refusal") {
    if (!isActionAllowed(brand, "rto")) {
      nextStatus = "human_required";
      nextStep = "escalated";
      await sendReply(templates.brandActionDisabled(lang, "RTO/cancellation"), "escalated");
    } else {
      nextPending = {
        actionType: "rto",
        reason: /not\s+order|never\s+order|nahi\s+kiya|ऑर्डर नहीं|ஆர்டர் செய்யவில்லை/i.test(rawText)
          ? "Customer states order was not placed"
          : "Customer refused delivery",
      };
      nextStatus = "awaiting_confirmation";
      nextStep = "awaiting_confirmation";
      await repo.upsertCustomerOutcome({
        shipmentId: shipment.id,
        conversationId: full.id,
        outcomeType: "rto",
        confirmationStatus: "pending",
      });
      await sendReply(templates.confirmRto(lang), "confirm_rto");
    }
  }
  // 8. ADDRESS UPDATE (supports multi-turn assembly + format check + live pincode serviceability!)
  else if (
    extracted.intent === "address_update" ||
    full.currentStep === "collecting_pincode" ||
    full.currentStep === "collecting_landmark"
  ) {
    if (!isActionAllowed(brand, "address_update")) {
      nextStatus = "human_required";
      nextStep = "escalated";
      await sendReply(templates.brandActionDisabled(lang, "address update"), "escalated");
    } else {
      const mergedLine1 =
        extracted.corrected_address ||
        (pending?.actionType === "address_update" ? pending.line1 : undefined);
      const mergedLandmark =
        extracted.landmark ||
        (pending?.actionType === "address_update" ? pending.landmark : undefined);
      const mergedCity =
        extracted.city ||
        (pending?.actionType === "address_update" ? pending.city : undefined) ||
        shipment.city ||
        "Bengaluru";
      const rawPincode =
        extracted.pincode ||
        (full.currentStep === "collecting_pincode" ? rawText.match(/\d{4,7}/)?.[0] ?? null : null) ||
        (pending?.actionType === "address_update" ? pending.pincode : undefined);

      // Step 8a: Reject malformed pincode BEFORE asking for confirmation!
      if (rawPincode && !indianPincodeSchema.safeParse(rawPincode).success) {
        nextPending = {
          actionType: "address_update",
          line1: mergedLine1,
          landmark: mergedLandmark,
          city: mergedCity,
          pincode: undefined,
        };
        nextStatus = "active";
        nextStep = "collecting_pincode";
        await repo.addShipmentEvent({
          shipmentId: shipment.id,
          eventType: "PINCODE_REJECTED",
          description: `Rejected invalid pincode format: ${rawPincode}.`,
          metadata: { reason: "invalid_format" },
        });
        await sendReply(templates.invalidPincode(lang, rawPincode), "invalid_pincode");
      } else {
        // Check missing fields
        const missing: string[] = [];
        if (!mergedLine1) missing.push(lang === "hi" ? "मकान/फ्लैट नंबर और पूरा पता" : lang === "ta" ? "முழு முகவரி (வீட்டு எண்)" : "house/flat number and street address");
        if (!mergedLandmark) missing.push(lang === "hi" ? "पास का लैंडमार्क" : lang === "ta" ? "அருகிலுள்ள அடையாளம்" : "nearby landmark");
        if (!rawPincode) missing.push(lang === "hi" ? "6 अंकों का पिनकोड" : lang === "ta" ? "6 இலக்க பின்கோடு" : "6-digit pincode");

        if (missing.length > 0) {
          nextPending = {
            actionType: "address_update",
            line1: mergedLine1,
            landmark: mergedLandmark,
            city: mergedCity,
            pincode: rawPincode ?? undefined,
          };
          nextStatus = "active";
          nextStep = !rawPincode
            ? "collecting_pincode"
            : !mergedLandmark
              ? "collecting_landmark"
              : "collecting_address";
          await sendReply(templates.askMissingAddressFields(lang, missing), "collecting_address");
        } else {
          // Step 8b: Verify live pincode serviceability via TMS if available!
          let serviceable: boolean | null = null;
          if (tmsClient) {
            try {
              const svc = await tmsClient.checkPincodeServiceability(rawPincode!);
              if (!svc.valid || !svc.serviceable) {
                nextPending = {
                  actionType: "address_update",
                  line1: mergedLine1,
                  landmark: mergedLandmark,
                  city: mergedCity,
                  pincode: undefined,
                  pincodeServiceable: false,
                };
                nextStatus = "active";
                nextStep = "collecting_pincode";
                await repo.addShipmentEvent({
                  shipmentId: shipment.id,
                  eventType: "PINCODE_REJECTED",
                  description: `TMS reported pincode ${rawPincode} is not serviceable.`,
                  metadata: { pincode: rawPincode, valid: svc.valid, serviceable: svc.serviceable },
                });
                await sendReply(templates.unserviceablePincode(lang, rawPincode!), "unserviceable_pincode");
                // Exit early after saving state
                const updated = await repo.updateConversation(full.id, {
                  status: nextStatus,
                  detectedLanguage: lang,
                  currentIntent: extracted.intent,
                  currentStep: nextStep,
                  pendingAction: nextPending,
                  totalInputTokens,
                  totalOutputTokens,
                  estimatedCostInr,
                  lastMessageAt: now,
                });
                return { conversation: updated, messages: replies.map((text) => ({ text })) };
              }
              serviceable = true;
            } catch (err) {
              // Never fabricate serviceability! Mark explicitly as unverified (null).
              logger.warn("Pincode serviceability check unavailable; marking unverified", {
                pincode: rawPincode,
                error: err instanceof Error ? err.message : String(err),
              });
              serviceable = null;
            }
          }

          nextPending = {
            actionType: "address_update",
            line1: mergedLine1!,
            landmark: mergedLandmark!,
            city: mergedCity,
            pincode: rawPincode!,
            pincodeServiceable: serviceable,
          };
          nextStatus = "awaiting_confirmation";
          nextStep = "awaiting_confirmation";

          await repo.upsertCustomerOutcome({
            shipmentId: shipment.id,
            conversationId: full.id,
            outcomeType: "address_update",
            correctedAddress: mergedLine1!,
            landmark: mergedLandmark!,
            correctedPincode: rawPincode!,
            pincodeServiceable: serviceable,
            confirmationStatus: "pending",
          });

          await repo.addShipmentEvent({
            shipmentId: shipment.id,
            eventType: "ADDRESS_COLLECTED",
            description: `Collected address update (PIN ${rawPincode}, serviceability: ${
              serviceable === true ? "verified" : "unverified"
            }). Awaiting customer confirmation.`,
            metadata: { pincode: rawPincode, serviceable },
          });

          await sendReply(
            templates.confirmAddress(lang, mergedLine1!, mergedLandmark!, mergedCity, rawPincode!, serviceable),
            "confirm_address"
          );
        }
      }
    }
  }
  // 9. RESCHEDULE / SLOT COLLECTION (enforces IST today..+3 days, no Sundays!)
  else if (
    extracted.intent === "reschedule" ||
    full.currentStep === "collecting_slot"
  ) {
    if (!isActionAllowed(brand, "reattempt")) {
      nextStatus = "human_required";
      nextStep = "escalated";
      await sendReply(templates.brandActionDisabled(lang, "rescheduling"), "escalated");
    } else {
      const validDates = getValidDeliveryDates(now);
      const requestedDate =
        extracted.delivery_date ||
        (extracted.day_offset !== null ? addIstDays(now, extracted.day_offset) : null) ||
        (pending?.actionType === "reattempt" ? pending.date ?? null : null);
      const requestedSlot: DeliverySlot | null =
        extracted.new_delivery_slot ||
        (pending?.actionType === "reattempt" ? pending.slot ?? null : null);

      if (requestedDate) {
        const dateCheck = validateReattemptDate(requestedDate, now);
        if (!dateCheck.valid) {
          nextPending = {
            actionType: "reattempt",
            date: undefined,
            slot: requestedSlot ?? undefined,
          };
          nextStatus = "active";
          nextStep = "collecting_slot";
          await sendReply(
            templates.rejectSundayOrRange(lang, requestedDate, validDates, isSunday(requestedDate)),
            "invalid_date"
          );
        } else if (!requestedSlot) {
          nextPending = {
            actionType: "reattempt",
            date: requestedDate,
            dayOffset: extracted.day_offset,
          };
          nextStatus = "active";
          nextStep = "collecting_slot";
          await sendReply(templates.askSlot(lang, validDates, requestedDate, null), "collecting_slot");
        } else {
          nextPending = {
            actionType: "reattempt",
            date: requestedDate,
            slot: requestedSlot,
            dayOffset: extracted.day_offset,
            note: `Customer requested ${requestedDate} (${requestedSlot}) via chat`,
          };
          nextStatus = "awaiting_confirmation";
          nextStep = "awaiting_confirmation";

          await repo.upsertCustomerOutcome({
            shipmentId: shipment.id,
            conversationId: full.id,
            outcomeType: "reattempt",
            newDeliveryDate: requestedDate,
            newDeliverySlot: requestedSlot,
            confirmationStatus: "pending",
          });

          await repo.addShipmentEvent({
            shipmentId: shipment.id,
            eventType: "DELIVERY_SLOT_COLLECTED",
            description: `Collected re-attempt slot: ${formatDateReadable(requestedDate)} (${requestedSlot}). Awaiting customer confirmation.`,
            metadata: { date: requestedDate, slot: requestedSlot },
          });

          await sendReply(templates.confirmReattempt(lang, requestedDate, requestedSlot), "confirm_reattempt");
        }
      } else {
        nextPending = {
          actionType: "reattempt",
          slot: requestedSlot ?? undefined,
        };
        nextStatus = "active";
        nextStep = "collecting_slot";
        await sendReply(templates.askSlot(lang, validDates, null, requestedSlot), "collecting_slot");
      }
    }
  }
  // 10. FALLBACK / CLARIFICATION
  else {
    await sendReply(templates.redirect(lang), "clarification");
  }

  const updatedConversation = await repo.updateConversation(full.id, {
    status: nextStatus,
    detectedLanguage: lang,
    currentIntent: extracted.intent,
    currentStep: nextStep,
    pendingAction: nextPending,
    optedOut,
    optedOutAt,
    abuseStrikes,
    totalInputTokens,
    totalOutputTokens,
    estimatedCostInr,
    lastMessageAt: now,
    resolvedAt,
  });

  return {
    conversation: updatedConversation,
    messages: replies.map((text) => ({ text })),
    executedAction,
    tmsWriteStatus,
  };
}

async function executeActionAndUpdateState(params: {
  repo: Repository;
  shipment: ShipmentRecord;
  conversationId: string;
  tmsClient: TmsClient | null;
  actionType: "reattempt" | "address_update" | "prepaid" | "rto";
  payload: Record<string, unknown>;
  pending: PendingActionPayload;
  disableTmsWrites?: boolean;
}): Promise<{ ok: boolean; status: "succeeded" | "failed" | "uncertain"; paymentLink?: string | null }> {
  const { repo, shipment, conversationId, tmsClient, actionType, payload, pending, disableTmsWrites } =
    params;

  let writeStatus: "succeeded" | "failed" | "uncertain" = "failed";
  let paymentLink: string | null = null;

  if (disableTmsWrites) {
    // Evaluation harness offline mode - records intent/outcome cleanly without calling external TMS.
    writeStatus = "succeeded";
    paymentLink = actionType === "prepaid" ? `https://pay.dellivery.example/${shipment.awb}` : null;
  } else if (!tmsClient) {
    // Honest behavior: never pretend a TMS write succeeded when no TMS client/key is configured!
    await repo.addShipmentEvent({
      shipmentId: shipment.id,
      eventType: "TMS_WRITE_SKIPPED_NO_KEY",
      description: `Cannot execute ${actionType} on TMS because TMS_API_KEY is not configured. Flagged for ops.`,
      metadata: { actionType },
    });
    await repo.upsertCustomerOutcome({
      shipmentId: shipment.id,
      conversationId,
      outcomeType: actionType,
      newDeliveryDate: pending.date ?? null,
      newDeliverySlot: pending.slot ?? null,
      correctedAddress: pending.line1 ?? null,
      correctedPincode: pending.pincode ?? null,
      pincodeServiceable: pending.pincodeServiceable ?? null,
      landmark: pending.landmark ?? null,
      prepaidRequested: actionType === "prepaid",
      confirmationStatus: "confirmed",
    });
    return { ok: false, status: "failed" };
  } else {
    const res = await executeIdempotentTmsWrite({
      repo,
      shipmentId: shipment.id,
      awb: shipment.awb,
      conversationId,
      actionType,
      payload,
      getShipment: (awb) => tmsClient.getShipment(awb),
      sendWrite: (key) => {
        if (actionType === "reattempt") {
          return tmsClient.scheduleReattempt(
            shipment.awb,
            {
              date: String(payload.date),
              slot: payload.slot as DeliverySlot,
              note: String(payload.note || "Rescheduled via NDR Rescue"),
            },
            key
          );
        }
        if (actionType === "address_update") {
          return tmsClient.updateAddress(
            shipment.awb,
            {
              line1: String(payload.line1),
              landmark: String(payload.landmark),
              city: String(payload.city),
              pincode: String(payload.pincode),
            },
            key
          );
        }
        if (actionType === "prepaid") {
          return tmsClient.switchToPrepaid(shipment.awb, key);
        }
        return tmsClient.markRto(
          shipment.awb,
          { reason: String(payload.reason || "Customer confirmed RTO") },
          key
        );
      },
    });
    writeStatus = res.status;
    if (res.tmsResponse && typeof res.tmsResponse === "object") {
      const link = (res.tmsResponse as Record<string, unknown>).payment_link;
      if (typeof link === "string") paymentLink = link;
    }
  }

  const ok = writeStatus === "succeeded";

  await repo.upsertCustomerOutcome({
    shipmentId: shipment.id,
    conversationId,
    outcomeType: actionType,
    newDeliveryDate: pending.date ?? null,
    newDeliverySlot: pending.slot ?? null,
    correctedAddress: pending.line1 ?? null,
    correctedPincode: pending.pincode ?? null,
    pincodeServiceable: pending.pincodeServiceable ?? null,
    landmark: pending.landmark ?? null,
    prepaidRequested: actionType === "prepaid",
    paymentLink,
    confirmationStatus: ok ? "executed" : "failed",
  });

  if (ok) {
    if (actionType === "reattempt") {
      await repo.updateShipment(shipment.id, { deliveryStatus: "REATTEMPT_SCHEDULED" });
      await repo.addShipmentEvent({
        shipmentId: shipment.id,
        eventType: "DELIVERY_RESCHEDULED",
        description: `Delivery re-attempt scheduled for ${pending.date} (${pending.slot}).`,
        metadata: { date: pending.date, slot: pending.slot },
      });
    } else if (actionType === "address_update") {
      await repo.updateShipment(shipment.id, {
        deliveryAddress: String(payload.line1),
        landmark: String(payload.landmark),
        city: String(payload.city),
        pincode: String(payload.pincode),
        deliveryStatus: "ADDRESS_UPDATED",
      });
      await repo.addShipmentEvent({
        shipmentId: shipment.id,
        eventType: "ADDRESS_UPDATED",
        description: `Delivery address updated to PIN ${payload.pincode}.`,
        metadata: { pincode: payload.pincode, city: payload.city },
      });
    } else if (actionType === "prepaid") {
      await repo.updateShipment(shipment.id, {
        paymentMode: "PREPAID_PENDING",
        paymentLink,
        deliveryStatus: "PREPAID_PENDING",
      });
      await repo.addShipmentEvent({
        shipmentId: shipment.id,
        eventType: "PREPAID_LINK_SENT",
        description: "Switched shipment to prepaid and generated payment link.",
        metadata: { hasPaymentLink: Boolean(paymentLink) },
      });
    } else if (actionType === "rto") {
      await repo.updateShipment(shipment.id, { deliveryStatus: "RTO_CONFIRMED" });
      await repo.addShipmentEvent({
        shipmentId: shipment.id,
        eventType: "RTO_CONFIRMED",
        description: `RTO confirmed: ${String(payload.reason)}.`,
        metadata: { reason: payload.reason },
      });
    }
  }

  return { ok, status: writeStatus, paymentLink };
}
