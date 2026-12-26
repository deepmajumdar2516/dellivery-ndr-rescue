import type { Repository } from "@/lib/database/repository";
import { buildIdempotencyKey } from "@/lib/utils/crypto";
import { logger } from "@/lib/utils/logger";
import type { RecoveryActionRecord, RecoveryActionType } from "@/types/domain";
import { TmsApiError, type TmsShipment, type TmsWriteResponse } from "./types";

function norm(s: string | null | undefined): string {
  return (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

/**
 * Checks whether an intended write action is already reflected in live TMS shipment state.
 * Used BOTH before retrying uncertain writes AND to prevent duplicate delivery scheduling.
 */
export function doesShipmentReflectAction(
  shipment: TmsShipment,
  actionType: RecoveryActionType,
  payload: Record<string, unknown>
): boolean {
  switch (actionType) {
    case "reattempt": {
      const targetDate = String(payload.date ?? "");
      const targetSlot = String(payload.slot ?? "");
      return (
        shipment.status === "REATTEMPT_SCHEDULED" &&
        shipment.next_attempt?.date === targetDate &&
        shipment.next_attempt?.slot === targetSlot
      );
    }
    case "address_update": {
      const targetPin = norm(String(payload.pincode ?? ""));
      const targetLine1 = norm(String(payload.line1 ?? ""));
      return (
        norm(shipment.address?.pincode) === targetPin &&
        norm(shipment.address?.line1) === targetLine1
      );
    }
    case "prepaid": {
      return (
        shipment.payment_mode === "PREPAID_PENDING" ||
        shipment.payment_mode === "PREPAID" ||
        Boolean(shipment.payment_link)
      );
    }
    case "rto": {
      return shipment.status === "RTO_CONFIRMED";
    }
    case "opt_out": {
      return shipment.opted_out === true;
    }
    default:
      return false;
  }
}

export interface SafeWriteResult {
  success: boolean;
  reconciled: boolean;
  deduplicated: boolean;
  status: "succeeded" | "failed" | "uncertain";
  action: RecoveryActionRecord;
  tmsResponse?: TmsWriteResponse | Record<string, unknown> | null;
  errorMessage?: string;
}

export interface SafeWriteParams {
  repo: Repository;
  shipmentId: string;
  awb: string;
  conversationId?: string | null;
  actionType: RecoveryActionType;
  payload: Record<string, unknown>;
  getShipment: (awb: string) => Promise<TmsShipment>;
  sendWrite: (idempotencyKey: string) => Promise<TmsWriteResponse>;
  maxAttempts?: number;
}

/**
 * Guarantees idempotent, reconciled TMS write-backs:
 * 1. Derives a stable Idempotency-Key from (awb, actionType, canonical payload).
 * 2. Journals the intended action locally BEFORE sending the network request.
 * 3. Deduplicates already-succeeded actions without hitting TMS again.
 * 4. On uncertain failures (timeout / dropped response / 5xx), NEVER blindly retries:
 *    reads GET /v1/shipments/{awb} first and reconciles against actual state.
 * 5. Retries only when reconciled as NOT yet applied, reusing the exact same Idempotency-Key.
 */
export async function executeIdempotentTmsWrite(
  params: SafeWriteParams
): Promise<SafeWriteResult> {
  const {
    repo,
    shipmentId,
    awb,
    conversationId,
    actionType,
    payload,
    sendWrite,
    maxAttempts = 3,
  } = params;

  const idempotencyKey = buildIdempotencyKey(awb, actionType, payload);
  let action = await repo.getRecoveryActionByKey(idempotencyKey);

  // Already succeeded previously - deduplicate immediately.
  if (action && action.status === "succeeded") {
    logger.info("Skipping duplicate TMS write (already succeeded)", {
      awb,
      actionType,
      idempotencyKey,
    });
    return {
      success: true,
      reconciled: false,
      deduplicated: true,
      status: "succeeded",
      action,
      tmsResponse: action.tmsResponse,
    };
  }

  // Create journal entry BEFORE any external write call.
  if (!action) {
    action = await repo.createRecoveryAction({
      shipmentId,
      conversationId: conversationId ?? null,
      actionType,
      idempotencyKey,
      payload,
      status: "pending",
    });
  } else if (action.status === "uncertain" || action.status === "processing") {
    // Reconcile prior uncertain attempt BEFORE touching TMS write endpoint.
    const reconciled = await tryReconcile(params, action);
    if (reconciled) return reconciled;
  }

  // Extra guard against duplicate reattempt scheduling across different payload notes.
  if (actionType === "reattempt") {
    const existingActions = await repo.listRecoveryActionsForShipment(shipmentId);
    const matchingPrior = existingActions.find(
      (a) =>
        a.id !== action!.id &&
        a.actionType === "reattempt" &&
        a.status === "succeeded" &&
        String(a.payload.date ?? "") === String(payload.date ?? "") &&
        String(a.payload.slot ?? "") === String(payload.slot ?? "")
    );
    if (matchingPrior) {
      action = await repo.updateRecoveryAction(action.id, {
        status: "succeeded",
        reconciledAt: new Date(),
        tmsResponse: matchingPrior.tmsResponse ?? { deduplicatedFrom: matchingPrior.idempotencyKey },
      });
      await repo.addShipmentEvent({
        shipmentId,
        eventType: "TMS_WRITE_DEDUPLICATED",
        description: `Prevented duplicate re-attempt for ${payload.date} (${payload.slot}).`,
        metadata: { idempotencyKey, matchedActionId: matchingPrior.id },
      });
      return {
        success: true,
        reconciled: false,
        deduplicated: true,
        status: "succeeded",
        action,
        tmsResponse: action.tmsResponse,
      };
    }
  }

  await repo.addShipmentEvent({
    shipmentId,
    eventType: "TMS_WRITE_INITIATED",
    description: `Initiated TMS ${actionType} update (key ${idempotencyKey.slice(-8)}).`,
    metadata: { actionType, idempotencyKey },
  });

  let attempts = action.attempts;
  let lastError: unknown;

  for (let i = 1; i <= maxAttempts; i++) {
    attempts += 1;
    action = await repo.updateRecoveryAction(action.id, {
      status: "processing",
      attempts,
      errorMessage: null,
    });

    try {
      const response = await sendWrite(idempotencyKey);
      action = await repo.updateRecoveryAction(action.id, {
        status: "succeeded",
        tmsResponse: response as unknown as Record<string, unknown>,
        errorMessage: null,
      });
      await repo.addShipmentEvent({
        shipmentId,
        eventType: "TMS_UPDATE_SUCCESS",
        description: `TMS ${actionType} succeeded.`,
        metadata: { actionType, idempotencyKey, status: response.status },
      });
      return {
        success: true,
        reconciled: false,
        deduplicated: false,
        status: "succeeded",
        action,
        tmsResponse: response,
      };
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isValidationFail =
        err instanceof TmsApiError && err.status >= 400 && err.status < 500 && err.status !== 429;

      // Definitive client error (e.g., 422 unserviceable pincode / Sunday) - do NOT retry.
      if (isValidationFail) {
        action = await repo.updateRecoveryAction(action.id, {
          status: "failed",
          errorMessage: msg,
        });
        await repo.addShipmentEvent({
          shipmentId,
          eventType: "TMS_UPDATE_FAILED",
          description: `TMS ${actionType} rejected (${err.status}): ${msg}`,
          metadata: { actionType, idempotencyKey, status: err.status },
        });
        return {
          success: false,
          reconciled: false,
          deduplicated: false,
          status: "failed",
          action,
          errorMessage: msg,
        };
      }

      // Uncertain write outcome (timeout, network drop, 5xx) - mark uncertain and reconcile!
      const isUncertain = err instanceof TmsApiError ? err.isUncertainWriteOutcome : true;
      if (isUncertain) {
        action = await repo.updateRecoveryAction(action.id, {
          status: "uncertain",
          errorMessage: msg,
        });
        await repo.addShipmentEvent({
          shipmentId,
          eventType: "TMS_WRITE_UNCERTAIN",
          description: `TMS ${actionType} response lost/failed; reconciling shipment state before retry.`,
          metadata: { actionType, idempotencyKey, attempt: attempts },
        });

        const reconciled = await tryReconcile(params, action);
        if (reconciled) return reconciled;

        // Reconciliation confirmed the write did NOT land, so retrying with same Idempotency-Key is safe.
        if (i < maxAttempts) continue;

        return {
          success: false,
          reconciled: false,
          deduplicated: false,
          status: "uncertain",
          action,
          errorMessage: msg,
        };
      }

      // 429 rate-limited write was definitely rejected before processing - safe to retry after loop delay.
      if (i >= maxAttempts) {
        action = await repo.updateRecoveryAction(action.id, {
          status: "failed",
          errorMessage: msg,
        });
        await repo.addShipmentEvent({
          shipmentId,
          eventType: "TMS_UPDATE_FAILED",
          description: `TMS ${actionType} failed after ${attempts} attempts.`,
          metadata: { actionType, idempotencyKey },
        });
        return {
          success: false,
          reconciled: false,
          deduplicated: false,
          status: "failed",
          action,
          errorMessage: msg,
        };
      }
    }
  }

  return {
    success: false,
    reconciled: false,
    deduplicated: false,
    status: action.status === "uncertain" ? "uncertain" : "failed",
    action,
    errorMessage: lastError instanceof Error ? lastError.message : "Unknown TMS write error",
  };
}

async function tryReconcile(
  params: SafeWriteParams,
  action: RecoveryActionRecord
): Promise<SafeWriteResult | null> {
  const { repo, shipmentId, awb, actionType, payload, getShipment } = params;
  try {
    const live = await getShipment(awb);
    if (doesShipmentReflectAction(live, actionType, payload)) {
      const updated = await repo.updateRecoveryAction(action.id, {
        status: "succeeded",
        reconciledAt: new Date(),
        tmsResponse: {
          reconciled: true,
          awb: live.awb,
          status: live.status,
          next_attempt: live.next_attempt,
          address: live.address,
          payment_mode: live.payment_mode,
          payment_link: live.payment_link ?? null,
          opted_out: live.opted_out,
        },
        errorMessage: null,
      });
      await repo.addShipmentEvent({
        shipmentId,
        eventType: "TMS_RECONCILED_SUCCESS",
        description: `Reconciled uncertain ${actionType} write against TMS - outcome confirmed applied without duplicate write.`,
        metadata: { actionType, idempotencyKey: action.idempotencyKey },
      });
      return {
        success: true,
        reconciled: true,
        deduplicated: false,
        status: "succeeded",
        action: updated,
        tmsResponse: updated.tmsResponse,
      };
    }
    return null;
  } catch (reconcileErr) {
    // Cannot inspect TMS state - DO NOT blindly retry! Keep status uncertain.
    const errMsg = reconcileErr instanceof Error ? reconcileErr.message : String(reconcileErr);
    const stillUncertain = await repo.updateRecoveryAction(action.id, {
      status: "uncertain",
      errorMessage: `Reconciliation read failed: ${errMsg}`,
    });
    await repo.addShipmentEvent({
      shipmentId,
      eventType: "TMS_RECONCILIATION_FAILED",
      description: `Unable to verify TMS state for uncertain ${actionType} write; halted retries to prevent duplicates.`,
      metadata: { actionType, idempotencyKey: action.idempotencyKey },
    });
    return {
      success: false,
      reconciled: false,
      deduplicated: false,
      status: "uncertain",
      action: stillUncertain,
      errorMessage: errMsg,
    };
  }
}
