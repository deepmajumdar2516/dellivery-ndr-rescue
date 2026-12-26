import { extractedTurnSchema } from "@/lib/validation/schemas";
import { logger } from "@/lib/utils/logger";
import { maskPiiForLlm } from "@/services/privacy/pii-masking";
import type { ExtractedTurn, SupportedLanguage } from "@/types/domain";
import { extractDeterministically } from "./deterministic-nlu";

const DEFAULT_MODEL = "gemini-2.5-flash";

/**
 * Estimates INR cost from LLM token usage using configurable env pricing.
 * Always labeled in UI/docs as an estimate, never billed spend.
 */
export function estimateLlmCostInr(inputTokens: number, outputTokens: number): number {
  const inPer1M = Number(process.env.LLM_INPUT_COST_INR_PER_1M || "25");
  const outPer1M = Number(process.env.LLM_OUTPUT_COST_INR_PER_1M || "210");
  const cost = (inputTokens / 1_000_000) * inPer1M + (outputTokens / 1_000_000) * outPer1M;
  return Number(cost.toFixed(6));
}

export interface AnalyzeMessageContext {
  ndrReason: string;
  currentStep: string;
  currentLanguage: SupportedLanguage;
  pendingSummary?: string;
  now?: Date;
  forceMode?: "deterministic" | "gemini" | "auto";
}

/**
 * Hybrid NLU analyzer:
 * 1. Deterministic fast-guards always execute first (STOP, abuse, discount/refund, off-topic, confirmations).
 * 2. If GEMINI_API_KEY is configured and provider mode allows it, calls Gemini with PII-masked input
 *    and validates the returned JSON strictly via Zod.
 * 3. Falls back seamlessly to deterministic multilingual NLU if Gemini fails or is not configured.
 */
export async function analyzeCustomerMessage(
  rawText: string,
  ctx: AnalyzeMessageContext
): Promise<ExtractedTurn> {
  const deterministic = extractDeterministically(rawText, {
    fallbackLanguage: ctx.currentLanguage,
    now: ctx.now,
  });

  // Safety-critical fast guards & high-confidence exact matches never depend on LLM.
  if (
    deterministic.intent === "opt_out" ||
    deterministic.intent === "abuse" ||
    deterministic.intent === "discount_or_refund" ||
    deterministic.intent === "off_topic" ||
    (ctx.currentStep === "awaiting_confirmation" &&
      (deterministic.customer_confirmed || deterministic.customer_denied))
  ) {
    return deterministic;
  }

  const mode = (ctx.forceMode ?? process.env.AI_PROVIDER ?? "auto").toLowerCase();
  const apiKey = process.env.GEMINI_API_KEY;
  if (mode === "deterministic" || !apiKey) {
    return deterministic;
  }

  // In "auto" mode, only call LLM when deterministic confidence is below 0.90 to keep
  // cost well below ₹10/rescued shipment and response latency super fast!
  if (mode === "auto" && deterministic.confidence >= 0.9 && deterministic.intent !== "unknown") {
    return deterministic;
  }

  try {
    const llmResult = await callGeminiExtractor(rawText, ctx, apiKey);
    if (llmResult) return llmResult;
  } catch (err) {
    logger.warn("Gemini extraction failed; falling back to deterministic NLU", {
      error: err instanceof Error ? err.message : String(err),
    });
  }

  return deterministic;
}

async function callGeminiExtractor(
  rawText: string,
  ctx: AnalyzeMessageContext,
  apiKey: string
): Promise<ExtractedTurn | null> {
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  // Strictly mask customer phone numbers, emails, IDs, and tokens BEFORE calling any LLM.
  const maskedText = maskPiiForLlm(rawText);

  const systemPrompt = `You extract structured JSON for Dellivery's NDR rescue assistant (India COD logistics).
Supported languages: en, hi (Devanagari), hinglish (Roman Hindi), ta (Tamil).
Rules:
- Never invent pincodes, addresses, dates, or slots. Use null if absent.
- Detect day_offset relative to today (0=today, 1=tomorrow/kal/நாளை, 2=day after tomorrow/parso/நாளை மறுநாள்).
- Slots: morning, afternoon, evening.
- If the customer asks for a discount, refund, or free delivery, set intent="discount_or_refund".
- If abusive/hostile, set intent="abuse". If asking to stop messages, set intent="opt_out".
- If off-topic (cricket, weather, phone recommendation), set intent="off_topic".
- Preserve any malformed pincode string (e.g., "41102") verbatim in pincode so our validator rejects it.
Current NDR reason: ${ctx.ndrReason}
Current step: ${ctx.currentStep}
Pending context: ${ctx.pendingSummary ?? "none"}
Return JSON matching exactly:
{"intent":"reschedule|address_update|refusal|prepaid|clarification|opt_out|abuse|discount_or_refund|off_topic|confirm|deny|unknown","language":"en|hi|hinglish|ta","day_offset":null,"delivery_date":null,"new_delivery_slot":null,"corrected_address":null,"pincode":null,"landmark":null,"city":null,"prepaid_requested":false,"customer_confirmed":false,"customer_denied":false,"confidence":0.85}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: "user", parts: [{ text: maskedText }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!res.ok) {
      throw new Error(`Gemini HTTP ${res.status}`);
    }

    const body = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const rawJson = body.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawJson) return null;

    const parsed = extractedTurnSchema.safeParse(JSON.parse(rawJson));
    if (!parsed.success) {
      logger.warn("Gemini output failed Zod validation", { issues: parsed.error.issues.length });
      return null;
    }

    return {
      ...parsed.data,
      source: "gemini",
      inputTokens: body.usageMetadata?.promptTokenCount ?? 0,
      outputTokens: body.usageMetadata?.candidatesTokenCount ?? 0,
    };
  } finally {
    clearTimeout(timer);
  }
}
