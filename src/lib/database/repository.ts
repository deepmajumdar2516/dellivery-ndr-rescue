import type {
  BrandRecord,
  ConversationRecord,
  CustomerOutcomeRecord,
  EvaluationRunRecord,
  MessageRecord,
  PendingActionPayload,
  RecoveryActionRecord,
  ShipmentEventRecord,
  ShipmentItem,
  ShipmentRecord,
  TmsSyncStateRecord,
} from "@/types/domain";

export interface ShipmentFilter {
  search?: string;
  filter?:
    | "all"
    | "pending"
    | "contacted"
    | "resolved"
    | "rescued"
    | "rto_confirmed"
    | "human_required";
  brandId?: string;
  reason?: string;
  source?: "all" | "operational" | "tms_sync" | "pilot_import" | "webhook" | "eval_api";
  page?: number;
  pageSize?: number;
}

export interface ShipmentListItem extends ShipmentRecord {
  brand: BrandRecord;
  latestConversation: ConversationRecord | null;
}

export interface ShipmentDetail extends ShipmentRecord {
  brand: BrandRecord;
  conversations: (ConversationRecord & { messages: MessageRecord[] })[];
  events: ShipmentEventRecord[];
  recoveryActions: RecoveryActionRecord[];
  customerOutcomes: CustomerOutcomeRecord[];
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface UpsertShipmentInput {
  awb: string;
  ndrId?: string | null;
  orderId: string;
  customerName: string;
  maskedPhone: string;
  deliveryAddress: string;
  landmark?: string | null;
  pincode: string;
  city: string;
  brandId: string;
  ndrReason: string;
  courierRemark?: string | null;
  deliveryStatus?: string;
  attemptCount?: number;
  paymentMode?: string;
  codAmount?: number;
  paymentLink?: string | null;
  preferredLanguage?: string | null;
  items?: ShipmentItem[] | null;
  source?: string;
  attemptedAt?: Date | null;
}

export interface CreateConversationInput {
  shipmentId: string;
  status?: string;
  detectedLanguage?: string;
  currentIntent?: string | null;
  currentStep?: string;
  pendingAction?: PendingActionPayload | null;
  encryptedTmsKey?: string | null;
}

export interface UpdateConversationInput {
  status?: string;
  detectedLanguage?: string;
  currentIntent?: string | null;
  currentStep?: string;
  pendingAction?: PendingActionPayload | null;
  reminderSent?: boolean;
  reminderSentAt?: Date | null;
  optedOut?: boolean;
  optedOutAt?: Date | null;
  humanTakeover?: boolean;
  takeoverBy?: string | null;
  abuseStrikes?: number;
  encryptedTmsKey?: string | null;
  totalInputTokens?: number;
  totalOutputTokens?: number;
  estimatedCostInr?: number;
  lastMessageAt?: Date;
  resolvedAt?: Date | null;
}

export interface Repository {
  // Brands
  listBrands(): Promise<BrandRecord[]>;
  getBrandById(id: string): Promise<BrandRecord | null>;
  upsertBrand(brandName: string): Promise<BrandRecord>;
  updateBrand(
    id: string,
    patch: Partial<
      Pick<
        BrandRecord,
        | "preferredTone"
        | "supportedLanguages"
        | "allowedActions"
        | "reminderEnabled"
        | "reminderDelayMinutes"
      >
    >
  ): Promise<BrandRecord>;

  // Shipments
  listShipments(filter: ShipmentFilter): Promise<PaginatedResult<ShipmentListItem>>;
  getShipmentById(id: string): Promise<ShipmentDetail | null>;
  getShipmentByAwb(awb: string): Promise<ShipmentRecord | null>;
  upsertShipment(input: UpsertShipmentInput): Promise<ShipmentRecord>;
  updateShipment(
    id: string,
    patch: Partial<
      Pick<
        ShipmentRecord,
        | "deliveryAddress"
        | "landmark"
        | "pincode"
        | "city"
        | "deliveryStatus"
        | "paymentMode"
        | "paymentLink"
        | "attemptCount"
        | "ndrReason"
        | "courierRemark"
      >
    >
  ): Promise<ShipmentRecord>;
  getAllShipmentsForAnalytics(): Promise<
    Array<{
      shipment: ShipmentRecord & { brand: BrandRecord };
      latestConversation: ConversationRecord | null;
      latestOutcome: CustomerOutcomeRecord | null;
    }>
  >;

  // Conversations
  listConversations(params?: {
    status?: string;
    search?: string;
    humanTakeover?: boolean;
    limit?: number;
  }): Promise<
    Array<
      ConversationRecord & {
        shipment: ShipmentRecord & { brand: BrandRecord };
        messageCount: number;
        lastMessage: MessageRecord | null;
      }
    >
  >;
  getConversationById(
    id: string
  ): Promise<
    | (ConversationRecord & {
        shipment: ShipmentRecord & { brand: BrandRecord };
        messages: MessageRecord[];
      })
    | null
  >;
  findLatestConversationForShipment(shipmentId: string): Promise<ConversationRecord | null>;
  createConversation(input: CreateConversationInput): Promise<ConversationRecord>;
  updateConversation(id: string, patch: UpdateConversationInput): Promise<ConversationRecord>;
  findEligibleForReminder(cutoffBefore: Date): Promise<
    Array<ConversationRecord & { shipment: ShipmentRecord & { brand: BrandRecord } }>
  >;

  // Messages
  addMessage(input: {
    conversationId: string;
    sender: string;
    messageText: string;
    language: string;
    intent?: string | null;
    metadata?: Record<string, unknown> | null;
  }): Promise<MessageRecord>;
  getMessages(conversationId: string, includeInternal?: boolean): Promise<MessageRecord[]>;

  // Events
  addShipmentEvent(input: {
    shipmentId: string;
    eventType: string;
    description: string;
    metadata?: Record<string, unknown> | null;
  }): Promise<ShipmentEventRecord>;
  getShipmentEvents(shipmentId: string): Promise<ShipmentEventRecord[]>;

  // Recovery Actions (Idempotency Journal)
  getRecoveryActionByKey(idempotencyKey: string): Promise<RecoveryActionRecord | null>;
  listRecoveryActionsForShipment(shipmentId: string): Promise<RecoveryActionRecord[]>;
  createRecoveryAction(input: {
    shipmentId: string;
    conversationId?: string | null;
    actionType: string;
    idempotencyKey: string;
    payload: Record<string, unknown>;
    status?: string;
  }): Promise<RecoveryActionRecord>;
  updateRecoveryAction(
    id: string,
    patch: Partial<
      Pick<
        RecoveryActionRecord,
        "status" | "attempts" | "tmsResponse" | "errorMessage" | "reconciledAt"
      >
    >
  ): Promise<RecoveryActionRecord>;

  // Outcomes
  upsertCustomerOutcome(input: {
    shipmentId: string;
    conversationId?: string | null;
    outcomeType: string;
    newDeliverySlot?: string | null;
    newDeliveryDate?: string | null;
    correctedAddress?: string | null;
    correctedPincode?: string | null;
    pincodeServiceable?: boolean | null;
    landmark?: string | null;
    prepaidRequested?: boolean;
    paymentLink?: string | null;
    confirmationStatus: string;
  }): Promise<CustomerOutcomeRecord>;

  // Evaluations
  createEvaluationRun(input: {
    mode: string;
    totalCases: number;
    passedCases: number;
    failedCases: number;
    outcomeAccuracy: number;
    languageAccuracy: number;
    estimatedCostInr: number;
    results: Record<string, unknown>;
  }): Promise<EvaluationRunRecord>;
  listEvaluationRuns(limit?: number): Promise<EvaluationRunRecord[]>;

  // Sync State
  getSyncState(): Promise<TmsSyncStateRecord>;
  updateSyncState(
    patch: Partial<
      Pick<TmsSyncStateRecord, "lastPage" | "totalSynced" | "lastSyncedAt" | "status" | "errorMessage">
    >
  ): Promise<TmsSyncStateRecord>;
}
