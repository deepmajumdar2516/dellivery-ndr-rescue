export type SupportedLanguage = "en" | "hi" | "hinglish" | "ta";

export type DeliverySlot = "morning" | "afternoon" | "evening";

export type NdrReasonCode =
  | "CUSTOMER_NOT_REACHABLE"
  | "ADDRESS_ISSUE"
  | "FUTURE_DELIVERY_REQUESTED"
  | "CUSTOMER_REFUSED"
  | "COD_NOT_READY"
  | string;

export type ConversationStatus =
  | "pending"
  | "active"
  | "awaiting_confirmation"
  | "resolved"
  | "rto_confirmed"
  | "opted_out"
  | "closed_abusive"
  | "human_required";

export type ConversationStep =
  | "awaiting_customer_reply"
  | "collecting_slot"
  | "collecting_address"
  | "collecting_pincode"
  | "collecting_landmark"
  | "confirming_refusal"
  | "confirming_prepaid"
  | "awaiting_confirmation"
  | "completed"
  | "opted_out"
  | "escalated";

export type RecoveryActionType =
  | "reattempt"
  | "address_update"
  | "prepaid"
  | "rto"
  | "opt_out";

export type RecoveryActionStatus =
  | "pending"
  | "processing"
  | "succeeded"
  | "failed"
  | "uncertain";

export type ConversationIntent =
  | "reschedule"
  | "address_update"
  | "refusal"
  | "prepaid"
  | "clarification"
  | "opt_out"
  | "abuse"
  | "discount_or_refund"
  | "off_topic"
  | "confirm"
  | "deny"
  | "unknown";

export type MessageSender = "customer" | "ai" | "agent" | "system";

export interface ShipmentItem {
  sku: string;
  name: string;
  qty: number;
}

export interface PendingActionPayload {
  actionType: Exclude<RecoveryActionType, "opt_out">;
  date?: string; // YYYY-MM-DD (IST)
  slot?: DeliverySlot;
  dayOffset?: number | null;
  note?: string;
  line1?: string;
  landmark?: string;
  city?: string;
  pincode?: string;
  pincodeServiceable?: boolean | null;
  reason?: string;
}

export interface ExtractedTurn {
  intent: ConversationIntent;
  language: SupportedLanguage;
  day_offset: number | null;
  delivery_date: string | null;
  new_delivery_slot: DeliverySlot | null;
  corrected_address: string | null;
  pincode: string | null;
  landmark: string | null;
  city: string | null;
  prepaid_requested: boolean;
  customer_confirmed: boolean;
  customer_denied: boolean;
  confidence: number;
  source?: "deterministic" | "gemini";
  inputTokens?: number;
  outputTokens?: number;
}

export interface BrandRecord {
  id: string;
  brandName: string;
  preferredTone: string;
  supportedLanguages: string[];
  allowedActions: string[];
  reminderEnabled: boolean;
  reminderDelayMinutes: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface ShipmentRecord {
  id: string;
  awb: string;
  ndrId: string | null;
  orderId: string;
  customerName: string;
  maskedPhone: string;
  deliveryAddress: string;
  landmark: string | null;
  pincode: string;
  city: string;
  brandId: string;
  brand?: BrandRecord;
  ndrReason: string;
  courierRemark: string | null;
  deliveryStatus: string;
  attemptCount: number;
  paymentMode: string;
  codAmount: number;
  paymentLink: string | null;
  preferredLanguage: string | null;
  items: ShipmentItem[] | null;
  source: string;
  attemptedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ConversationRecord {
  id: string;
  shipmentId: string;
  shipment?: ShipmentRecord;
  status: string;
  detectedLanguage: string;
  currentIntent: string | null;
  currentStep: string;
  pendingAction: PendingActionPayload | null;
  reminderSent: boolean;
  reminderSentAt: Date | null;
  optedOut: boolean;
  optedOutAt: Date | null;
  humanTakeover: boolean;
  takeoverBy: string | null;
  abuseStrikes: number;
  encryptedTmsKey: string | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostInr: number;
  startedAt: Date;
  lastMessageAt: Date;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface MessageRecord {
  id: string;
  conversationId: string;
  sender: string;
  messageText: string;
  language: string;
  intent: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface ShipmentEventRecord {
  id: string;
  shipmentId: string;
  eventType: string;
  description: string;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

export interface RecoveryActionRecord {
  id: string;
  shipmentId: string;
  conversationId: string | null;
  actionType: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  status: string;
  attempts: number;
  tmsResponse: Record<string, unknown> | null;
  errorMessage: string | null;
  reconciledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CustomerOutcomeRecord {
  id: string;
  shipmentId: string;
  conversationId: string | null;
  outcomeType: string;
  newDeliverySlot: string | null;
  newDeliveryDate: string | null;
  correctedAddress: string | null;
  correctedPincode: string | null;
  pincodeServiceable: boolean | null;
  landmark: string | null;
  prepaidRequested: boolean;
  paymentLink: string | null;
  confirmationStatus: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface EvaluationRunRecord {
  id: string;
  mode: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  outcomeAccuracy: number;
  languageAccuracy: number;
  estimatedCostInr: number;
  results: Record<string, unknown>;
  createdAt: Date;
}

export interface TmsSyncStateRecord {
  id: string;
  lastPage: number;
  totalSynced: number;
  lastSyncedAt: Date | null;
  status: string;
  errorMessage: string | null;
  updatedAt: Date;
}
