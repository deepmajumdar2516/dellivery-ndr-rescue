import { z } from "zod";

export const supportedLanguageSchema = z.enum(["en", "hi", "hinglish", "ta"]);
export const deliverySlotSchema = z.enum(["morning", "afternoon", "evening"]);

export const evalCreateConversationSchema = z.object({
  awb: z.string().trim().min(3).max(80),
  tms_api_key: z.string().trim().min(4).max(256),
});

export const evalSendMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export const chatMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
});

export const operatorMessageSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  internal: z.boolean().optional().default(false),
  operatorName: z.string().trim().min(1).max(100).optional().default("Ops Agent"),
});

export const takeoverSchema = z.object({
  action: z.enum(["takeover", "resume", "manual_resolve"]),
  operatorName: z.string().trim().min(1).max(100).optional().default("Ops Agent"),
  note: z.string().trim().max(500).optional(),
});

export const brandUpdateSchema = z.object({
  preferredTone: z
    .enum(["polite_concise", "warm_friendly", "formal_enterprise"])
    .optional(),
  supportedLanguages: z.array(supportedLanguageSchema).min(1).optional(),
  allowedActions: z
    .array(z.enum(["reattempt", "address_update", "prepaid", "rto"]))
    .min(1)
    .optional(),
  reminderEnabled: z.boolean().optional(),
  reminderDelayMinutes: z.number().int().min(5).max(1440).optional(),
});

export const extractedTurnSchema = z.object({
  intent: z.enum([
    "reschedule",
    "address_update",
    "refusal",
    "prepaid",
    "clarification",
    "opt_out",
    "abuse",
    "discount_or_refund",
    "off_topic",
    "confirm",
    "deny",
    "unknown",
  ]),
  language: supportedLanguageSchema,
  day_offset: z.number().int().min(0).max(14).nullable().default(null),
  delivery_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  new_delivery_slot: deliverySlotSchema.nullable().default(null),
  corrected_address: z.string().trim().max(300).nullable().default(null),
  pincode: z.string().trim().max(12).nullable().default(null),
  landmark: z.string().trim().max(120).nullable().default(null),
  city: z.string().trim().max(80).nullable().default(null),
  prepaid_requested: z.boolean().default(false),
  customer_confirmed: z.boolean().default(false),
  customer_denied: z.boolean().default(false),
  confidence: z.number().min(0).max(1).default(0.5),
});

export const indianPincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, "Pincode must be a valid 6-digit Indian pincode");

export const reattemptPayloadSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot: deliverySlotSchema,
  note: z.string().max(300).optional(),
});

export const addressUpdatePayloadSchema = z.object({
  line1: z.string().trim().min(5).max(300),
  landmark: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  pincode: indianPincodeSchema,
});

export const tmsWebhookSchema = z.object({
  event: z.string().optional(),
  data: z.record(z.unknown()).optional(),
  awb: z.string().optional(),
  ndr_id: z.string().optional(),
  reason_code: z.string().optional(),
});
