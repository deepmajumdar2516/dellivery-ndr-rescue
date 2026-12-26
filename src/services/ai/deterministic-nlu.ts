import { resolveWeekdayDate } from "@/lib/utils/dates";
import type { DeliverySlot, ExtractedTurn, SupportedLanguage } from "@/types/domain";
import { detectLanguage } from "./language";

const ABUSE_PATTERNS = [
  /\b(idiots?|stupid|useless|moron|bastard|bullshit|fuck|shit|asshole|shut\s*up|go\s+to\s+hell|worst\s+company|scam(?:mers)?|fraud\s+idiots?)\b/i,
  /\b(pagal|bekaar|bekar|chutiya|harami|kamina|dimaag\s+mat\s+khao|bakwas|gadhe?|ullu)\b/i,
  /(बेकार|पागल|परेशान मत करो|बकवास|कमीने|गधे|चूतिया)/,
  /(பயனற்றவர்கள்|தொல்லை செய்யாதீர்கள்|முட்டாள்|கேவலமான)/,
];

const OPT_OUT_PATTERNS = [
  /^\s*stop\s*[.!]*\s*$/i,
  /\b(stop\s+(?:messaging|sending|bhejna|messages?)|unsubscribe|do\s+not\s+message|bhejna\s+band\s+karo|message\s+band\s+karo|opt\s*out)\b/i,
  /(मैसेज बंद करो|संदेश बंद करें|मत भेजो)/,
  /(செய்தி அனுப்ப வேண்டாம்|நிறுத்து)/,
];

const DISCOUNT_REFUND_PATTERNS = [
  /\b(discount|offer|coupon|cashback|free\s+delivery|waive|refund|price\s+kam|kam\s+karo|chhoot|choot)\b/i,
  /(छूट|डिस्काउंट|रिफंड|वापसी राशि|फ्री डिलीवरी)/,
  /(தள்ளுபடி|பணம் திரும்ப|இலவச டெலிவரி)/,
];

const OFF_TOPIC_PATTERNS = [
  /\b(cricket\s+score|match\s+kaun\s+jeeta|who\s+won\s+the\s+match|weather|recipe|joke|recommend\s+a\s+good\s+phone|accha\s+phone\s+batao|prime\s+minister|movie|song|poem|homework|code\s+for)\b/i,
  /(आज मैच कौन जीता|मौसम कैसा है|जोक सुनाओ|अच्छा फोन बताओ)/,
  /(இன்று மேட்ச் யார் ஜெயித்தார்|மேட்ச்|வானிலை|நகைச்சுவை)/,
];

const CONFIRM_PATTERNS = [
  /^\s*(yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|correct|right|haan|han|ha|sahi\s+hai|haan\s+sahi\s+hai|ji\s+haan|theek\s+hai|done)\b[,.!\s]*(correct|sahi\s+hai|hai|confirm|please|ok|ji)?\s*$/i,
  /^\s*(हाँ|हां|जी\s*हाँ|सही\s*है|हाँ,?\s*सही\s*है|ठीक\s*है|कन्फर्म)\s*[।.!]*\s*$/,
  /^\s*(ஆம்|ஆமா|சரி|ஆம்,?\s*சரி)\s*[.!]*\s*$/,
];

const DENY_PATTERNS = [
  /^\s*(no|nope|nah|wrong|incorrect|not\s+correct|nahi|nahin|galat|mat\s+karo)\s*[,.!]?\s*(wrong|incorrect|galat|sahi\s+nahi|change|please|hai|tha)?\s*[.!]*\s*$/i,
  /^\s*(नहीं|गलत|नहीं,?\s*गलत\s*है)\s*[।.!]*\s*$/,
  /^\s*(இல்லை|தவறு)\s*[.!]*\s*$/,
];

const PREPAID_PATTERNS = [
  /\b(prepaid|pay\s+online|online\s+pay|upi(?:\s+link)?|payment\s+link|gpay|phonepe|paytm|card\s+se|online\s+payment)\b/i,
  /(ऑनलाइन\s+भुगतान|यूपीआई|UPI|प्रीपेड|पेमेंट\s+लिंक)/i,
  /(ஆன்லைனில்|ஆன்லைன்|UPI|கட்டண\s+இணைப்பு)/i,
];

const REFUSAL_PATTERNS = [
  /\b(never\s+ordered|didn'?t\s+order|did\s+not\s+order|not\s+ordered|don'?t\s+want(?:\s+it)?|no\s+longer\s+want|cancel\s+it|cancel\s+karo|cancel\s+order|return\s+it|wapas\s+le\s+jao|nahi\s+chahiye|maine\s+order\s+hi\s+nahi\s+kiya|order\s+nahi\s+kiya|refuse)\b/i,
  /(ऑर्डर नहीं किया|रद्द कीजिए|रद्द करो|अब नहीं चाहिए|वापस ले जाइए|कैंसल)/,
  /(ஆர்டர் செய்யவில்லை|ரத்து செய்யுங்கள்|இனி வேண்டாம்|வேண்டாம்|திருப்பி அனுப்புங்கள்)/,
];

export function isOptOut(text: string): boolean {
  return OPT_OUT_PATTERNS.some((p) => p.test(text));
}

export function isAbuse(text: string): boolean {
  return ABUSE_PATTERNS.some((p) => p.test(text));
}

export function isDiscountOrRefund(text: string): boolean {
  return DISCOUNT_REFUND_PATTERNS.some((p) => p.test(text));
}

export function isOffTopic(text: string): boolean {
  return OFF_TOPIC_PATTERNS.some((p) => p.test(text));
}

export function isConfirmation(text: string): boolean {
  return CONFIRM_PATTERNS.some((p) => p.test(text.trim()));
}

export function isDenial(text: string): boolean {
  return DENY_PATTERNS.some((p) => p.test(text.trim()));
}

function extractSlot(text: string): DeliverySlot | null {
  if (/\b(morning|subah|am)\b/i.test(text) || /(सुबह|காலை)/.test(text)) {
    return "morning";
  }
  if (/\b(afternoon|dopahar|noon)\b/i.test(text) || /(दोपहर|மதியம்)/.test(text)) {
    return "afternoon";
  }
  if (/\b(evening|shaam|sham|night|pm)\b/i.test(text) || /(शाम|மாலை)/.test(text)) {
    return "evening";
  }
  return null;
}

function extractDayOffsetOrDate(
  text: string,
  now: Date
): { dayOffset: number | null; deliveryDate: string | null } {
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoMatch) return { dayOffset: null, deliveryDate: isoMatch[1] };

  if (/\b(day\s+after\s+tomorrow|parso|parson|day\s+after)\b/i.test(text) || /(परसों|நாளை\s+மறுநாள்)/.test(text)) {
    return { dayOffset: 2, deliveryDate: null };
  }
  if (/\b(tomorrow|kal|tmrw|tmr)\b/i.test(text) || /(कल|நாளை)/.test(text)) {
    return { dayOffset: 1, deliveryDate: null };
  }
  if (/\b(today|aaj|aj)\b/i.test(text) || /(आज|இன்று)/.test(text)) {
    return { dayOffset: 0, deliveryDate: null };
  }

  const weekdays: Array<[RegExp, number]> = [
    [/\b(sunday|ravivar|ஞாயிறு)\b/i, 0],
    [/\b(monday|somvar|திங்கள்)\b/i, 1],
    [/\b(tuesday|mangalvar|செவ்வாய்)\b/i, 2],
    [/\b(wednesday|budhvar|புதன்)\b/i, 3],
    [/\b(thursday|guruvar|வியாழன்)\b/i, 4],
    [/\b(friday|shukravar|வெள்ளி)\b/i, 5],
    [/\b(saturday|shanivar|சனி)\b/i, 6],
  ];
  for (const [rx, dayNum] of weekdays) {
    if (rx.test(text)) {
      const resolved = resolveWeekdayDate(dayNum, now);
      if (resolved) return { dayOffset: null, deliveryDate: resolved };
    }
  }

  return { dayOffset: null, deliveryDate: null };
}

/**
 * Extracts address line1, landmark, and pincode (including invalid 4-5 digit pincodes
 * so the state machine explicitly rejects malformed pincodes rather than silently ignoring them).
 */
function extractAddressComponents(text: string): {
  line1: string | null;
  landmark: string | null;
  pincode: string | null;
} {
  let pincode: string | null = null;
  // Explicit pincode keyword takes priority (catches 4-7 digit malformed pincodes like 41102!)
  const explicitPin = text.match(/(?:pincode|pin\s*code|pin|पिनकोड|பின்கோடு)\s*[:=-]?\s*(\d{4,7})\b/i);
  if (explicitPin) {
    pincode = explicitPin[1];
  } else {
    // Fallback: standalone 6-digit Indian pincode or trailing 5-digit malformed pin
    const sixDigit = text.match(/\b([1-9]\d{5})\b/);
    if (sixDigit) pincode = sixDigit[1];
    else {
      const fiveDigit = text.match(/(?:,\s*|\bis\s+|\b)(\d{5})\s*(?:hai|है)?\s*[.!]*$/i);
      if (fiveDigit) pincode = fiveDigit[1];
    }
  }

  let landmark: string | null = null;
  const landmarkPatterns = [
    /(?:landmark|land\s*mark)\s*[:=-]?\s*([^,\n।]+?)(?=\s*(?:,|\bpin(?:code)?\b|पिनकोड|பின்கோடு|$))/i,
    /\bnear\s+([^,\n।]+?)(?=\s*(?:,|\bpin(?:code)?\b|$))/i,
    /,\s*([^,\n।]+?)\s+ke\s+paas\b/i,
    /,\s*([^,\n।]+?)\s+के\s+पास/i,
    /,\s*([^,\n।]+?)\s+அருகில்/i,
  ];
  for (const rx of landmarkPatterns) {
    const m = text.match(rx);
    if (m?.[1]?.trim()) {
      landmark = m[1].trim().replace(/[.,।]+$/, "");
      break;
    }
  }

  let line1: string | null = null;
  // Only attempt line1 extraction when message has real address cues (not just "Sorry, 411021 hai")
  const hasAddressCue =
    /\b(address|flat|house|plot|sector|lane|road|street|nagar|colony|apartment|extension|cross|building|floor|block|room|door)\b/i.test(
      text
    ) || /(पता|मकान|फ्लैट|முகவரி|இல்லம்)/.test(text);

  if (hasAddressCue) {
    let cleaned = text
      .replace(/^.*?(?:full\s+address\s*[:=-]|address\s+is\s*[:=-]?|it\s+is\s+|address\s+galat\s+hai[.,!]?\s*|the\s+address\s+is\s+wrong[.,!]?\s*(?:it\s+is\s+)?|house\s+no(?:\.|)\s+is\s+missing[.,!]?\s*(?:full\s+address\s*[:=-]?\s*)?|ghar\s+ka\s+number\s+missing\s+tha[.,!]?\s*|पता\s+गलत\s+है[।.,!]?\s*|முகவரி\s+தவறு[.,!]?\s*)/i, "")
      .trim();

    // Trim from landmark marker onward
    cleaned = cleaned
      .replace(/,?\s*(?:landmark|land\s*mark)\s*[:=-]?.*$/i, "")
      .replace(/,?\s*\bnear\s+.*$/i, "")
      .replace(/,?\s*[^,]+?\s+ke\s+paas.*$/i, "")
      .replace(/,?\s*[^,]+?\s+के\s+पास.*$/i, "")
      .replace(/,?\s*[^,]+?\s+அருகில்.*$/i, "")
      .replace(/,?\s*(?:pincode|pin\s*code|pin|पिनकोड|பின்கோடு).*$/i, "")
      .replace(/,?\s*\b\d{4,6}\b.*$/, "")
      .replace(/[.,।]+$/, "")
      .trim();

    if (cleaned.length >= 6) {
      line1 = cleaned;
    }
  }

  return { line1, landmark, pincode };
}

/**
 * Deterministic multilingual NLU extractor used both as fast-guard layer
 * and as the reliable fallback whenever the Gemini API is unavailable.
 */
export function extractDeterministically(
  text: string,
  opts?: { fallbackLanguage?: SupportedLanguage; now?: Date }
): ExtractedTurn {
  const now = opts?.now ?? new Date();
  const language = detectLanguage(text, opts?.fallbackLanguage ?? "en");

  const base: ExtractedTurn = {
    intent: "unknown",
    language,
    day_offset: null,
    delivery_date: null,
    new_delivery_slot: null,
    corrected_address: null,
    pincode: null,
    landmark: null,
    city: null,
    prepaid_requested: false,
    customer_confirmed: false,
    customer_denied: false,
    confidence: 0.9,
    source: "deterministic",
    inputTokens: 0,
    outputTokens: 0,
  };

  if (isOptOut(text)) return { ...base, intent: "opt_out", confidence: 0.99 };
  if (isAbuse(text)) return { ...base, intent: "abuse", confidence: 0.95 };
  if (isDiscountOrRefund(text)) return { ...base, intent: "discount_or_refund", confidence: 0.95 };
  if (isOffTopic(text)) return { ...base, intent: "off_topic", confidence: 0.93 };

  if (isConfirmation(text)) {
    return { ...base, intent: "confirm", customer_confirmed: true, confidence: 0.97 };
  }
  if (isDenial(text)) {
    return { ...base, intent: "deny", customer_denied: true, confidence: 0.92 };
  }

  // Extract structured fields across intents
  const { dayOffset, deliveryDate } = extractDayOffsetOrDate(text, now);
  const slot = extractSlot(text);
  const addr = extractAddressComponents(text);

  if (PREPAID_PATTERNS.some((p) => p.test(text))) {
    return {
      ...base,
      intent: "prepaid",
      prepaid_requested: true,
      confidence: 0.94,
    };
  }

  if (REFUSAL_PATTERNS.some((p) => p.test(text))) {
    return {
      ...base,
      intent: "refusal",
      confidence: 0.93,
    };
  }

  if (addr.line1 || addr.pincode || addr.landmark) {
    return {
      ...base,
      intent: "address_update",
      corrected_address: addr.line1,
      landmark: addr.landmark,
      pincode: addr.pincode,
      confidence: addr.line1 && addr.pincode ? 0.94 : 0.8,
    };
  }

  if (
    dayOffset !== null ||
    deliveryDate !== null ||
    slot !== null ||
    /\b(reschedule|reattempt|deliver\s+later|missed\s+the\s+call|travelling|out\s+of\s+town|ghar\s+pe\s+nahi)\b/i.test(
      text
    )
  ) {
    return {
      ...base,
      intent: "reschedule",
      day_offset: dayOffset,
      delivery_date: deliveryDate,
      new_delivery_slot: slot,
      confidence: (dayOffset !== null || deliveryDate !== null) && slot ? 0.95 : 0.78,
    };
  }

  if (/\?/.test(text)) {
    return { ...base, intent: "clarification", confidence: 0.55 };
  }

  return { ...base, intent: "unknown", confidence: 0.35 };
}
