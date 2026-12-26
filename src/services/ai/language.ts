import type { SupportedLanguage } from "@/types/domain";

const DEVANAGARI_REGEX = /[\u0900-\u097F]/;
const TAMIL_REGEX = /[\u0B80-\u0BFF]/;

const HINGLISH_MARKERS = new Set([
  "haan",
  "han",
  "nahi",
  "nahin",
  "nhi",
  "kal",
  "parso",
  "aaj",
  "subah",
  "dopahar",
  "shaam",
  "sham",
  "bhej",
  "bhejna",
  "bhejo",
  "batao",
  "karo",
  "kardo",
  "kar",
  "karta",
  "karti",
  "hoon",
  "hu",
  "hun",
  "hai",
  "hain",
  "tha",
  "thi",
  "the",
  "ghar",
  "mera",
  "meri",
  "mere",
  "maine",
  "main",
  "mujhe",
  "mera",
  "paas",
  "galat",
  "sahi",
  "chahiye",
  "chaiye",
  "lunga",
  "lungi",
  "le",
  "jao",
  "wapas",
  "band",
  "bekaar",
  "bekar",
  "pagal",
  "kya",
  "kyun",
  "kyu",
  "kaun",
  "jeeta",
  "accha",
  "acha",
  "theek",
  "thik",
  "toh",
  "abhi",
  "phir",
  "pehle",
  "bhaiya",
  "dimaag",
  "mat",
  "khao",
  "baat",
  "baar",
  "pareshan",
  "pata",
  "ruko",
  "aao",
  "aana",
  "mein",
  "pe",
  "par",
  "ko",
  "se",
  "hi",
  "bhi",
  "aur",
  "ya",
  "samajh",
]);

/**
 * Detects language among English (en), Hindi Devanagari (hi), Hinglish (hinglish), and Tamil (ta).
 * Pure short tokens like "STOP" preserve the fallback language unless unmistakably indicative.
 */
export function detectLanguage(
  text: string,
  fallback: SupportedLanguage = "en"
): SupportedLanguage {
  const trimmed = text.trim();
  if (!trimmed) return fallback;

  if (TAMIL_REGEX.test(trimmed)) return "ta";
  if (DEVANAGARI_REGEX.test(trimmed)) return "hi";

  // Keep previous language on universal single-word opt-out / numeric replies.
  if (/^(stop|unsubscribe|\d{4,6})$/i.test(trimmed)) {
    return fallback;
  }

  const tokens = trimmed
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  let hinglishHits = 0;
  for (const tok of tokens) {
    if (HINGLISH_MARKERS.has(tok)) hinglishHits += 1;
  }

  if (hinglishHits >= 2) return "hinglish";
  // Single strong Hinglish indicator in a short utterance
  const strongSingle = new Set([
    "haan",
    "nahi",
    "nahin",
    "parso",
    "kal",
    "subah",
    "dopahar",
    "shaam",
    "bhejo",
    "batao",
    "galat",
    "sahi",
    "chahiye",
    "wapas",
    "bekaar",
    "pagal",
    "kya",
    "kyun",
    "theek",
    "lunga",
    "bhaiya",
  ]);
  if (tokens.some((t) => strongSingle.has(t))) return "hinglish";

  return "en";
}

export function normalizeLanguage(
  lang: string | null | undefined,
  supported: string[] = ["en", "hi", "hinglish", "ta"]
): SupportedLanguage {
  const candidate = (lang ?? "").toLowerCase() as SupportedLanguage;
  if (
    ["en", "hi", "hinglish", "ta"].includes(candidate) &&
    (supported.length === 0 || supported.includes(candidate))
  ) {
    return candidate;
  }
  if (supported.includes("en")) return "en";
  return (supported[0] as SupportedLanguage) || "en";
}
