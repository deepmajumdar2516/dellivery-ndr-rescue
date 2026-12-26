import crypto from "crypto";
import type {
  CreateConversationInput,
  PaginatedResult,
  Repository,
  ShipmentDetail,
  ShipmentFilter,
  ShipmentListItem,
  UpdateConversationInput,
  UpsertShipmentInput,
} from "./repository";
import type {
  BrandRecord,
  ConversationRecord,
  CustomerOutcomeRecord,
  EvaluationRunRecord,
  MessageRecord,
  RecoveryActionRecord,
  ShipmentEventRecord,
  ShipmentRecord,
  TmsSyncStateRecord,
} from "@/types/domain";

const RESCUED_STATUSES = ["REATTEMPT_SCHEDULED", "ADDRESS_UPDATED", "PREPAID_PENDING"];

function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

/**
 * Clean in-memory Repository implementation used exclusively for automated tests
 * and explicit non-production testing (ALLOW_MEMORY_STORE=true).
 * Starts empty: never contains hardcoded or fake data.
 */
export function createMemoryRepository(): Repository {
  const brands = new Map<string, BrandRecord>();
  const shipments = new Map<string, ShipmentRecord>();
  const conversations = new Map<string, ConversationRecord>();
  const messages = new Map<string, MessageRecord>();
  const events = new Map<string, ShipmentEventRecord>();
  const actions = new Map<string, RecoveryActionRecord>();
  const outcomes = new Map<string, CustomerOutcomeRecord>();
  const evalRuns = new Map<string, EvaluationRunRecord>();
  let syncState: TmsSyncStateRecord = {
    id: "default",
    lastPage: 0,
    totalSynced: 0,
    lastSyncedAt: null,
    status: "idle",
    errorMessage: null,
    updatedAt: new Date(),
  };

  function getBrand(id: string): BrandRecord {
    const b = brands.get(id);
    if (!b) throw new Error(`Brand ${id} not found`);
    return b;
  }

  return {
    async listBrands() {
      return [...brands.values()].sort((a, b) => a.brandName.localeCompare(b.brandName));
    },
    async getBrandById(id) {
      return brands.get(id) ?? null;
    },
    async upsertBrand(brandName) {
      const clean = brandName.trim();
      const existing = [...brands.values()].find((b) => b.brandName === clean);
      if (existing) return existing;
      const now = new Date();
      const brand: BrandRecord = {
        id: genId("brd"),
        brandName: clean,
        preferredTone: "polite_concise",
        supportedLanguages: ["en", "hi", "hinglish", "ta"],
        allowedActions: ["reattempt", "address_update", "prepaid", "rto"],
        reminderEnabled: true,
        reminderDelayMinutes: 30,
        createdAt: now,
        updatedAt: now,
      };
      brands.set(brand.id, brand);
      return brand;
    },
    async updateBrand(id, patch) {
      const b = getBrand(id);
      const updated = { ...b, ...patch, updatedAt: new Date() };
      brands.set(id, updated);
      return updated;
    },

    async listShipments(filter: ShipmentFilter): Promise<PaginatedResult<ShipmentListItem>> {
      const page = Math.max(1, filter.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20));
      let list = [...shipments.values()].map((s) => {
        const convs = [...conversations.values()]
          .filter((c) => c.shipmentId === s.id)
          .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
        return { ...s, brand: getBrand(s.brandId), latestConversation: convs[0] ?? null };
      });

      if (filter.search?.trim()) {
        const q = filter.search.trim().toLowerCase();
        list = list.filter(
          (s) =>
            s.awb.toLowerCase().includes(q) ||
            s.orderId.toLowerCase().includes(q) ||
            s.customerName.toLowerCase().includes(q) ||
            s.city.toLowerCase().includes(q)
        );
      }
      if (filter.brandId) list = list.filter((s) => s.brandId === filter.brandId);
      if (filter.reason) list = list.filter((s) => s.ndrReason === filter.reason);
      if (filter.source === "operational") {
        list = list.filter((s) => s.source !== "eval_api");
      } else if (filter.source && filter.source !== "all") {
        list = list.filter((s) => s.source === filter.source);
      }

      switch (filter.filter) {
        case "pending":
          list = list.filter((s) => s.deliveryStatus === "NDR" && !s.latestConversation);
          break;
        case "contacted":
          list = list.filter((s) => s.latestConversation !== null);
          break;
        case "resolved":
          list = list.filter(
            (s) =>
              s.latestConversation &&
              ["resolved", "rto_confirmed", "opted_out"].includes(s.latestConversation.status)
          );
          break;
        case "rescued":
          list = list.filter((s) => RESCUED_STATUSES.includes(s.deliveryStatus));
          break;
        case "rto_confirmed":
          list = list.filter((s) => s.deliveryStatus === "RTO_CONFIRMED");
          break;
        case "human_required":
          list = list.filter(
            (s) =>
              s.latestConversation &&
              (s.latestConversation.status === "human_required" ||
                s.latestConversation.status === "closed_abusive" ||
                s.latestConversation.humanTakeover)
          );
          break;
      }

      list.sort(
        (a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id)
      );
      const total = list.length;
      const start = (page - 1) * pageSize;
      return {
        items: list.slice(start, start + pageSize),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },

    async getShipmentById(id): Promise<ShipmentDetail | null> {
      const s = shipments.get(id);
      if (!s) return null;
      const convs = [...conversations.values()]
        .filter((c) => c.shipmentId === s.id)
        .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())
        .map((c) => ({
          ...c,
          messages: [...messages.values()]
            .filter((m) => m.conversationId === c.id)
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
        }));
      return {
        ...s,
        brand: getBrand(s.brandId),
        conversations: convs,
        events: [...events.values()]
          .filter((e) => e.shipmentId === s.id)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
        recoveryActions: [...actions.values()]
          .filter((a) => a.shipmentId === s.id)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
        customerOutcomes: [...outcomes.values()]
          .filter((o) => o.shipmentId === s.id)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()),
      };
    },

    async getShipmentByAwb(awb) {
      const s = [...shipments.values()].find((item) => item.awb === awb);
      return s ? { ...s, brand: getBrand(s.brandId) } : null;
    },

    async upsertShipment(input: UpsertShipmentInput) {
      const existing = [...shipments.values()].find((item) => item.awb === input.awb);
      const now = new Date();
      if (existing) {
        const updated: ShipmentRecord = {
          ...existing,
          ndrReason: input.ndrReason,
          courierRemark: input.courierRemark ?? existing.courierRemark,
          attemptCount: input.attemptCount ?? existing.attemptCount,
          deliveryStatus: input.deliveryStatus ?? existing.deliveryStatus,
          paymentMode: input.paymentMode ?? existing.paymentMode,
          paymentLink: input.paymentLink ?? existing.paymentLink,
          landmark: input.landmark ?? existing.landmark,
          updatedAt: now,
        };
        shipments.set(existing.id, updated);
        return { ...updated, brand: getBrand(updated.brandId) };
      }
      const created: ShipmentRecord = {
        id: genId("shp"),
        awb: input.awb,
        ndrId: input.ndrId ?? null,
        orderId: input.orderId,
        customerName: input.customerName,
        maskedPhone: input.maskedPhone,
        deliveryAddress: input.deliveryAddress,
        landmark: input.landmark ?? null,
        pincode: input.pincode,
        city: input.city,
        brandId: input.brandId,
        ndrReason: input.ndrReason,
        courierRemark: input.courierRemark ?? null,
        deliveryStatus: input.deliveryStatus ?? "NDR",
        attemptCount: input.attemptCount ?? 1,
        paymentMode: input.paymentMode ?? "COD",
        codAmount: input.codAmount ?? 0,
        paymentLink: input.paymentLink ?? null,
        preferredLanguage: input.preferredLanguage ?? null,
        items: input.items ?? null,
        source: input.source ?? "tms_sync",
        attemptedAt: input.attemptedAt ?? null,
        createdAt: now,
        updatedAt: now,
      };
      shipments.set(created.id, created);
      return { ...created, brand: getBrand(created.brandId) };
    },

    async updateShipment(id, patch) {
      const s = shipments.get(id);
      if (!s) throw new Error(`Shipment ${id} not found`);
      const updated: ShipmentRecord = { ...s, ...patch, updatedAt: new Date() };
      shipments.set(id, updated);
      return { ...updated, brand: getBrand(updated.brandId) };
    },

    async getAllShipmentsForAnalytics() {
      return [...shipments.values()].map((s) => {
        const conv = [...conversations.values()]
          .filter((c) => c.shipmentId === s.id)
          .sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime())[0] ?? null;
        const out = [...outcomes.values()]
          .filter((o) => o.shipmentId === s.id)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
        return {
          shipment: { ...s, brand: getBrand(s.brandId) },
          latestConversation: conv,
          latestOutcome: out,
        };
      });
    },

    async listConversations(params) {
      let list = [...conversations.values()].map((c) => {
        const s = shipments.get(c.shipmentId)!;
        const msgs = [...messages.values()]
          .filter((m) => m.conversationId === c.id)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        return {
          ...c,
          shipment: { ...s, brand: getBrand(s.brandId) },
          messageCount: msgs.length,
          lastMessage: msgs[0] ?? null,
        };
      });
      if (params?.status && params.status !== "all") {
        list = list.filter((c) => c.status === params.status);
      }
      if (params?.humanTakeover !== undefined) {
        list = list.filter((c) => c.humanTakeover === params.humanTakeover);
      }
      if (params?.search?.trim()) {
        const q = params.search.trim().toLowerCase();
        list = list.filter(
          (c) =>
            c.shipment.awb.toLowerCase().includes(q) ||
            c.shipment.orderId.toLowerCase().includes(q) ||
            c.shipment.customerName.toLowerCase().includes(q)
        );
      }
      list.sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
      return list.slice(0, params?.limit ?? 100);
    },

    async getConversationById(id) {
      const c = conversations.get(id);
      if (!c) return null;
      const s = shipments.get(c.shipmentId);
      if (!s) return null;
      return {
        ...c,
        shipment: { ...s, brand: getBrand(s.brandId) },
        messages: [...messages.values()]
          .filter((m) => m.conversationId === c.id)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
      };
    },

    async findLatestConversationForShipment(shipmentId) {
      return (
        [...conversations.values()]
          .filter((c) => c.shipmentId === shipmentId)
          .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0] ?? null
      );
    },

    async createConversation(input: CreateConversationInput) {
      const now = new Date();
      const conv: ConversationRecord = {
        id: genId("conv"),
        shipmentId: input.shipmentId,
        status: input.status ?? "pending",
        detectedLanguage: input.detectedLanguage ?? "en",
        currentIntent: input.currentIntent ?? null,
        currentStep: input.currentStep ?? "awaiting_customer_reply",
        pendingAction: input.pendingAction ?? null,
        reminderSent: false,
        reminderSentAt: null,
        optedOut: false,
        optedOutAt: null,
        humanTakeover: false,
        takeoverBy: null,
        abuseStrikes: 0,
        encryptedTmsKey: input.encryptedTmsKey ?? null,
        totalInputTokens: 0,
        totalOutputTokens: 0,
        estimatedCostInr: 0,
        startedAt: now,
        lastMessageAt: now,
        resolvedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      conversations.set(conv.id, conv);
      return conv;
    },

    async updateConversation(id: string, patch: UpdateConversationInput) {
      const c = conversations.get(id);
      if (!c) throw new Error(`Conversation ${id} not found`);
      const updated: ConversationRecord = {
        ...c,
        ...patch,
        updatedAt: new Date(),
      };
      conversations.set(id, updated);
      return updated;
    },

    async findEligibleForReminder(cutoffBefore: Date) {
      return [...conversations.values()]
        .filter((c) => {
          if (c.reminderSent || c.optedOut || c.humanTakeover) return false;
          if (!["pending", "active", "awaiting_confirmation"].includes(c.status)) return false;
          if (c.lastMessageAt.getTime() > cutoffBefore.getTime()) return false;
          const hasCustomerReply = [...messages.values()].some(
            (m) => m.conversationId === c.id && m.sender === "customer"
          );
          if (hasCustomerReply) return false;
          const s = shipments.get(c.shipmentId);
          if (!s) return false;
          return getBrand(s.brandId).reminderEnabled;
        })
        .map((c) => {
          const s = shipments.get(c.shipmentId)!;
          return { ...c, shipment: { ...s, brand: getBrand(s.brandId) } };
        });
    },

    async addMessage(input) {
      const msg: MessageRecord = {
        id: genId("msg"),
        conversationId: input.conversationId,
        sender: input.sender,
        messageText: input.messageText,
        language: input.language,
        intent: input.intent ?? null,
        metadata: input.metadata ?? null,
        createdAt: new Date(),
      };
      messages.set(msg.id, msg);
      return msg;
    },

    async getMessages(conversationId, includeInternal = false) {
      return [...messages.values()]
        .filter((m) => m.conversationId === conversationId)
        .filter((m) => (includeInternal ? true : m.metadata?.internal !== true))
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    },

    async addShipmentEvent(input) {
      const evt: ShipmentEventRecord = {
        id: genId("evt"),
        shipmentId: input.shipmentId,
        eventType: input.eventType,
        description: input.description,
        metadata: input.metadata ?? null,
        createdAt: new Date(),
      };
      events.set(evt.id, evt);
      return evt;
    },

    async getShipmentEvents(shipmentId) {
      return [...events.values()]
        .filter((e) => e.shipmentId === shipmentId)
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    },

    async getRecoveryActionByKey(idempotencyKey) {
      return [...actions.values()].find((a) => a.idempotencyKey === idempotencyKey) ?? null;
    },

    async listRecoveryActionsForShipment(shipmentId) {
      return [...actions.values()]
        .filter((a) => a.shipmentId === shipmentId)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    },

    async createRecoveryAction(input) {
      if ([...actions.values()].some((a) => a.idempotencyKey === input.idempotencyKey)) {
        throw new Error(`Duplicate idempotencyKey: ${input.idempotencyKey}`);
      }
      const now = new Date();
      const rec: RecoveryActionRecord = {
        id: genId("act"),
        shipmentId: input.shipmentId,
        conversationId: input.conversationId ?? null,
        actionType: input.actionType,
        idempotencyKey: input.idempotencyKey,
        payload: input.payload,
        status: input.status ?? "pending",
        attempts: 0,
        tmsResponse: null,
        errorMessage: null,
        reconciledAt: null,
        createdAt: now,
        updatedAt: now,
      };
      actions.set(rec.id, rec);
      return rec;
    },

    async updateRecoveryAction(id, patch) {
      const rec = actions.get(id);
      if (!rec) throw new Error(`RecoveryAction ${id} not found`);
      const updated = { ...rec, ...patch, updatedAt: new Date() };
      actions.set(id, updated);
      return updated;
    },

    async upsertCustomerOutcome(input) {
      const existing = [...outcomes.values()]
        .filter((o) => o.shipmentId === input.shipmentId && o.outcomeType === input.outcomeType)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
      const now = new Date();
      if (existing) {
        const updated: CustomerOutcomeRecord = {
          ...existing,
          conversationId: input.conversationId ?? existing.conversationId,
          newDeliverySlot: input.newDeliverySlot ?? existing.newDeliverySlot,
          newDeliveryDate: input.newDeliveryDate ?? existing.newDeliveryDate,
          correctedAddress: input.correctedAddress ?? existing.correctedAddress,
          correctedPincode: input.correctedPincode ?? existing.correctedPincode,
          pincodeServiceable:
            input.pincodeServiceable !== undefined
              ? input.pincodeServiceable
              : existing.pincodeServiceable,
          landmark: input.landmark ?? existing.landmark,
          prepaidRequested:
            input.prepaidRequested !== undefined
              ? input.prepaidRequested
              : existing.prepaidRequested,
          paymentLink: input.paymentLink ?? existing.paymentLink,
          confirmationStatus: input.confirmationStatus,
          updatedAt: now,
        };
        outcomes.set(existing.id, updated);
        return updated;
      }
      const created: CustomerOutcomeRecord = {
        id: genId("out"),
        shipmentId: input.shipmentId,
        conversationId: input.conversationId ?? null,
        outcomeType: input.outcomeType,
        newDeliverySlot: input.newDeliverySlot ?? null,
        newDeliveryDate: input.newDeliveryDate ?? null,
        correctedAddress: input.correctedAddress ?? null,
        correctedPincode: input.correctedPincode ?? null,
        pincodeServiceable: input.pincodeServiceable ?? null,
        landmark: input.landmark ?? null,
        prepaidRequested: input.prepaidRequested ?? false,
        paymentLink: input.paymentLink ?? null,
        confirmationStatus: input.confirmationStatus,
        createdAt: now,
        updatedAt: now,
      };
      outcomes.set(created.id, created);
      return created;
    },

    async createEvaluationRun(input) {
      const rec: EvaluationRunRecord = {
        id: genId("eval"),
        ...input,
        createdAt: new Date(),
      };
      evalRuns.set(rec.id, rec);
      return rec;
    },

    async listEvaluationRuns(limit = 20) {
      return [...evalRuns.values()]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, limit);
    },

    async getSyncState() {
      return syncState;
    },

    async updateSyncState(patch) {
      syncState = { ...syncState, ...patch, updatedAt: new Date() };
      return syncState;
    },
  };
}
