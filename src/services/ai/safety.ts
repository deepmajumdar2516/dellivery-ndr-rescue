import type { SupportedLanguage } from "@/types/domain";
import { templates } from "./templates";

const FORBIDDEN_PROMISE_PATTERNS = [
  /\b(\d+%\s*(?:off|discount)|refund\s+(?:approved|guaranteed|will\s+be\s+given)|we\s+can\s+give\s+you\s+a\s+discount|free\s+delivery\s+guaranteed)\b/i,
];

/**
 * Post-generation policy guard ensuring no outbound AI message ever promises
 * unauthorized discounts, refunds, or free delivery.
 */
export function enforceOutboundSafety(
  message: string,
  lang: SupportedLanguage
): string {
  for (const pattern of FORBIDDEN_PROMISE_PATTERNS) {
    if (pattern.test(message)) {
      return templates.noPromise(lang);
    }
  }
  return message;
}
