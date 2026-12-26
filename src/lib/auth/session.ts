import crypto from "crypto";
import { NextRequest } from "next/server";

export function isCronAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // If unset in local dev, allow direct invocation.
  const auth = req.headers.get("authorization") || "";
  if (auth === `Bearer ${secret}`) return true;
  const headerSecret = req.headers.get("x-cron-secret") || "";
  return headerSecret === secret;
}

/**
 * Allows either a valid CRON_SECRET bearer header or an authenticated operator session
 * when DASHBOARD_ACCESS_CODE is configured (so dashboard Sync/Reminder buttons do not
 * fail with 401 for signed-in operators when CRON_SECRET is set in production).
 */
export function isCronOrOperatorAuthorized(req: NextRequest): boolean {
  if (isCronAuthorized(req)) return true;
  if (process.env.DASHBOARD_ACCESS_CODE && req.cookies.get("dellivery_ops_session")?.value === "ok") {
    return true;
  }
  return false;
}

export function isEvalApiEnabled(): boolean {
  return process.env.ENABLE_EVAL_API === "true";
}

export function verifyWebhookSignature(rawBody: string, signature: string | null): boolean {
  const secret = process.env.TMS_WEBHOOK_SECRET;
  if (!secret) return true; // Optional in sandbox where TMS does not sign webhooks.
  if (!signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(signature.replace(/^sha256=/, ""), "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Safe public projection of ConversationRecord - strictly strips encryptedTmsKey.
 */
export function toPublicConversation<T extends { encryptedTmsKey?: string | null }>(
  conv: T
): Omit<T, "encryptedTmsKey"> {
  const { encryptedTmsKey: _omit, ...rest } = conv;
  return rest;
}
