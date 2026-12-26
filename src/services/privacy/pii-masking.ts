/**
 * Reusable PII masking and secret redaction utilities.
 * Ensures customer phone numbers, emails, ID numbers, and API credentials
 * are never stored raw in logs or transmitted to third-party AI providers.
 */

const PHONE_REGEX = /(?:\+?91[\s-]?)?[6-9]\d{9}\b/g;
const GENERIC_LONG_NUMBER_REGEX = /\b\d{10,16}\b/g;
const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const AADHAAR_REGEX = /\b\d{4}\s\d{4}\s\d{4}\b/g;
const PAN_REGEX = /\b[A-Z]{5}\d{4}[A-Z]\b/g;
const API_KEY_REGEX = /\b(tms_[a-zA-Z0-9_-]{8,}|AIza[a-zA-Z0-9_-]{10,}|Bearer\s+[a-zA-Z0-9._-]+)\b/gi;

/** Mask a phone number so only the last 4 digits remain visible. */
export function maskPhoneNumber(phone: string | null | undefined): string {
  if (!phone) return "••••••";
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 4) return "••••••";
  return `••••••${digits.slice(-4)}`;
}

/** Mask an email address keeping only first character and domain. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!local || !domain) return "[REDACTED_EMAIL]";
  return `${local[0]}***@${domain}`;
}

/**
 * Scrub PII from customer messages before forwarding to external LLMs.
 * Note: 6-digit Indian pincodes are intentionally preserved so address
 * extraction works accurately; 10+ digit phone numbers and emails are masked.
 */
export function maskPiiForLlm(text: string): string {
  return text
    .replace(EMAIL_REGEX, "[REDACTED_EMAIL]")
    .replace(AADHAAR_REGEX, "[REDACTED_ID]")
    .replace(PAN_REGEX, "[REDACTED_ID]")
    .replace(PHONE_REGEX, "[REDACTED_PHONE]")
    .replace(GENERIC_LONG_NUMBER_REGEX, "[REDACTED_NUMBER]")
    .replace(API_KEY_REGEX, "[REDACTED_KEY]");
}

/** Redact sensitive fields from structured log payloads recursively. */
const SENSITIVE_KEY_PATTERN =
  /phone|mobile|email|token|api[_-]?key|secret|password|authorization|encrypted|address|line1|cookie/i;

export function sanitizeForLog(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) return value;
  if (typeof value === "string") {
    return value
      .replace(API_KEY_REGEX, "[REDACTED_KEY]")
      .replace(EMAIL_REGEX, "[REDACTED_EMAIL]")
      .replace(PHONE_REGEX, "[REDACTED_PHONE]")
      .replace(AADHAAR_REGEX, "[REDACTED_ID]")
      .replace(PAN_REGEX, "[REDACTED_ID]");
  }
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.map((v) => sanitizeForLog(v, depth + 1));
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = k.toLowerCase().includes("phone") && typeof v === "string"
          ? maskPhoneNumber(v)
          : "[REDACTED]";
      } else {
        out[k] = sanitizeForLog(v, depth + 1);
      }
    }
    return out;
  }
  return "[UNSERIALIZABLE]";
}
