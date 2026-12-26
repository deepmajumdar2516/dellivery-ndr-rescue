import { Prisma } from "@prisma/client";
import { getPrismaClient } from "./prisma";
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
  PendingActionPayload,
  RecoveryActionRecord,
  ShipmentEventRecord,
  ShipmentItem,
  ShipmentRecord,
  TmsSyncStateRecord,
} from "@/types/domain";

function mapShipment<T extends { items: Prisma.JsonValue | null }>(
  s: T
): Omit<T, "items"> & { items: ShipmentItem[] | null } {
  return {
    ...s,
    items: Array.isArray(s.items) ? (s.items as unknown as ShipmentItem[]) : null,
  };
}

function mapConversation<T extends { pendingAction: Prisma.JsonValue | null }>(
  c: T
): Omit<T, "pendingAction"> & { pendingAction: PendingActionPayload | null } {
  return {
    ...c,
    pendingAction:
      c.pendingAction && typeof c.pendingAction === "object"
        ? (c.pendingAction as unknown as PendingActionPayload)
        : null,
  };
}

function mapJsonObj(val: Prisma.JsonValue | null): Record<string, unknown> | null {
  return val && typeof val === "object" && !Array.isArray(val)
    ? (val as Record<string, unknown>)
    : null;
}

const RESCUED_STATUSES = ["REATTEMPT_SCHEDULED", "ADDRESS_UPDATED", "PREPAID_PENDING"];

export function createPrismaRepository(): Repository {
  const prisma = getPrismaClient();

  return {
    async listBrands(): Promise<BrandRecord[]> {
      return prisma.brand.findMany({ orderBy: { brandName: "asc" } });
    },

    async getBrandById(id: string): Promise<BrandRecord | null> {
      return prisma.brand.findUnique({ where: { id } });
    },

    async upsertBrand(brandName: string): Promise<BrandRecord> {
      return prisma.brand.upsert({
        where: { brandName: brandName.trim() },
        create: { brandName: brandName.trim() },
        update: {},
      });
    },

    async updateBrand(id, patch): Promise<BrandRecord> {
      return prisma.brand.update({ where: { id }, data: patch });
    },

    async listShipments(filter: ShipmentFilter): Promise<PaginatedResult<ShipmentListItem>> {
      const page = Math.max(1, filter.page ?? 1);
      const pageSize = Math.min(100, Math.max(1, filter.pageSize ?? 20));
      const where: Prisma.ShipmentWhereInput = {};

      if (filter.search?.trim()) {
        const q = filter.search.trim();
        where.OR = [
          { awb: { contains: q, mode: "insensitive" } },
          { orderId: { contains: q, mode: "insensitive" } },
          { customerName: { contains: q, mode: "insensitive" } },
          { city: { contains: q, mode: "insensitive" } },
        ];
      }
      if (filter.brandId) where.brandId = filter.brandId;
      if (filter.reason) where.ndrReason = filter.reason;
      if (filter.source === "operational") {
        where.source = { not: "eval_api" };
      } else if (filter.source && filter.source !== "all") {
        where.source = filter.source;
      }

      switch (filter.filter) {
        case "pending":
          where.deliveryStatus = "NDR";
          where.conversations = { none: {} };
          break;
        case "contacted":
          where.conversations = { some: {} };
          break;
        case "resolved":
          where.conversations = {
            some: { status: { in: ["resolved", "rto_confirmed", "opted_out"] } },
          };
          break;
        case "rescued":
          where.deliveryStatus = { in: RESCUED_STATUSES };
          break;
        case "rto_confirmed":
          where.deliveryStatus = "RTO_CONFIRMED";
          break;
        case "human_required":
          where.conversations = {
            some: {
              OR: [{ status: "human_required" }, { status: "closed_abusive" }, { humanTakeover: true }],
            },
          };
          break;
      }

      const [total, rows] = await Promise.all([
        prisma.shipment.count({ where }),
        prisma.shipment.findMany({
          where,
          include: {
            brand: true,
            conversations: {
              orderBy: { lastMessageAt: "desc" },
              take: 1,
            },
          },
          orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
      ]);

      return {
        items: rows.map((row) => ({
          ...mapShipment(row),
          brand: row.brand,
          latestConversation: row.conversations[0] ? mapConversation(row.conversations[0]) : null,
        })),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },

    async getShipmentById(id: string): Promise<ShipmentDetail | null> {
      const row = await prisma.shipment.findUnique({
        where: { id },
        include: {
          brand: true,
          conversations: {
            orderBy: { startedAt: "desc" },
            include: {
              messages: { orderBy: { createdAt: "asc" } },
            },
          },
          events: { orderBy: { createdAt: "asc" } },
          recoveryActions: { orderBy: { createdAt: "desc" } },
          customerOutcomes: { orderBy: { createdAt: "desc" } },
        },
      });
      if (!row) return null;
      return {
        ...mapShipment(row),
        brand: row.brand,
        conversations: row.conversations.map((c) => ({
          ...mapConversation(c),
          messages: c.messages.map((m) => ({ ...m, metadata: mapJsonObj(m.metadata) })),
        })),
        events: row.events.map((e) => ({ ...e, metadata: mapJsonObj(e.metadata) })),
        recoveryActions: row.recoveryActions.map((a) => ({
          ...a,
          payload: mapJsonObj(a.payload) ?? {},
          tmsResponse: mapJsonObj(a.tmsResponse),
        })),
        customerOutcomes: row.customerOutcomes,
      };
    },

    async getShipmentByAwb(awb: string): Promise<ShipmentRecord | null> {
      const row = await prisma.shipment.findUnique({
        where: { awb },
        include: { brand: true },
      });
      return row ? mapShipment(row) : null;
    },

    async upsertShipment(input: UpsertShipmentInput): Promise<ShipmentRecord> {
      const itemsJson = input.items
        ? (input.items as unknown as Prisma.InputJsonValue)
        : Prisma.JsonNull;
      const row = await prisma.shipment.upsert({
        where: { awb: input.awb },
        create: {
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
          items: itemsJson,
          source: input.source ?? "tms_sync",
          attemptedAt: input.attemptedAt ?? null,
        },
        update: {
          ndrReason: input.ndrReason,
          courierRemark: input.courierRemark ?? undefined,
          attemptCount: input.attemptCount ?? undefined,
          deliveryStatus: input.deliveryStatus ?? undefined,
          paymentMode: input.paymentMode ?? undefined,
          paymentLink: input.paymentLink ?? undefined,
          landmark: input.landmark ?? undefined,
        },
        include: { brand: true },
      });
      return mapShipment(row);
    },

    async updateShipment(id, patch): Promise<ShipmentRecord> {
      const row = await prisma.shipment.update({
        where: { id },
        data: patch,
        include: { brand: true },
      });
      return mapShipment(row);
    },

    async getAllShipmentsForAnalytics() {
      const rows = await prisma.shipment.findMany({
        include: {
          brand: true,
          conversations: { orderBy: { lastMessageAt: "desc" }, take: 1 },
          customerOutcomes: { orderBy: { createdAt: "desc" }, take: 1 },
        },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((row) => ({
        shipment: { ...mapShipment(row), brand: row.brand },
        latestConversation: row.conversations[0] ? mapConversation(row.conversations[0]) : null,
        latestOutcome: row.customerOutcomes[0] ?? null,
      }));
    },

    async listConversations(params) {
      const where: Prisma.ConversationWhereInput = {};
      if (params?.status && params.status !== "all") where.status = params.status;
      if (params?.humanTakeover !== undefined) where.humanTakeover = params.humanTakeover;
      if (params?.search?.trim()) {
        const q = params.search.trim();
        where.shipment = {
          OR: [
            { awb: { contains: q, mode: "insensitive" } },
            { orderId: { contains: q, mode: "insensitive" } },
            { customerName: { contains: q, mode: "insensitive" } },
          ],
        };
      }
      const rows = await prisma.conversation.findMany({
        where,
        include: {
          shipment: { include: { brand: true } },
          messages: { orderBy: { createdAt: "desc" }, take: 1 },
          _count: { select: { messages: true } },
        },
        orderBy: { lastMessageAt: "desc" },
        take: params?.limit ?? 100,
      });
      return rows.map((r) => ({
        ...mapConversation(r),
        shipment: { ...mapShipment(r.shipment), brand: r.shipment.brand },
        messageCount: r._count.messages,
        lastMessage: r.messages[0]
          ? { ...r.messages[0], metadata: mapJsonObj(r.messages[0].metadata) }
          : null,
      }));
    },

    async getConversationById(id: string) {
      const r = await prisma.conversation.findUnique({
        where: { id },
        include: {
          shipment: { include: { brand: true } },
          messages: { orderBy: { createdAt: "asc" } },
        },
      });
      if (!r) return null;
      return {
        ...mapConversation(r),
        shipment: { ...mapShipment(r.shipment), brand: r.shipment.brand },
        messages: r.messages.map((m) => ({ ...m, metadata: mapJsonObj(m.metadata) })),
      };
    },

    async findLatestConversationForShipment(shipmentId: string): Promise<ConversationRecord | null> {
      const r = await prisma.conversation.findFirst({
        where: { shipmentId },
        orderBy: { startedAt: "desc" },
      });
      return r ? mapConversation(r) : null;
    },

    async createConversation(input: CreateConversationInput): Promise<ConversationRecord> {
      const r = await prisma.conversation.create({
        data: {
          shipmentId: input.shipmentId,
          status: input.status ?? "pending",
          detectedLanguage: input.detectedLanguage ?? "en",
          currentIntent: input.currentIntent ?? null,
          currentStep: input.currentStep ?? "awaiting_customer_reply",
          pendingAction: input.pendingAction
            ? (input.pendingAction as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          encryptedTmsKey: input.encryptedTmsKey ?? null,
        },
      });
      return mapConversation(r);
    },

    async updateConversation(id: string, patch: UpdateConversationInput): Promise<ConversationRecord> {
      const data: Prisma.ConversationUpdateInput = {};
      if (patch.status !== undefined) data.status = patch.status;
      if (patch.detectedLanguage !== undefined) data.detectedLanguage = patch.detectedLanguage;
      if (patch.currentIntent !== undefined) data.currentIntent = patch.currentIntent;
      if (patch.currentStep !== undefined) data.currentStep = patch.currentStep;
      if (patch.pendingAction !== undefined) {
        data.pendingAction = patch.pendingAction
          ? (patch.pendingAction as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull;
      }
      if (patch.reminderSent !== undefined) data.reminderSent = patch.reminderSent;
      if (patch.reminderSentAt !== undefined) data.reminderSentAt = patch.reminderSentAt;
      if (patch.optedOut !== undefined) data.optedOut = patch.optedOut;
      if (patch.optedOutAt !== undefined) data.optedOutAt = patch.optedOutAt;
      if (patch.humanTakeover !== undefined) data.humanTakeover = patch.humanTakeover;
      if (patch.takeoverBy !== undefined) data.takeoverBy = patch.takeoverBy;
      if (patch.abuseStrikes !== undefined) data.abuseStrikes = patch.abuseStrikes;
      if (patch.encryptedTmsKey !== undefined) data.encryptedTmsKey = patch.encryptedTmsKey;
      if (patch.totalInputTokens !== undefined) data.totalInputTokens = patch.totalInputTokens;
      if (patch.totalOutputTokens !== undefined) data.totalOutputTokens = patch.totalOutputTokens;
      if (patch.estimatedCostInr !== undefined) data.estimatedCostInr = patch.estimatedCostInr;
      if (patch.lastMessageAt !== undefined) data.lastMessageAt = patch.lastMessageAt;
      if (patch.resolvedAt !== undefined) data.resolvedAt = patch.resolvedAt;

      const r = await prisma.conversation.update({ where: { id }, data });
      return mapConversation(r);
    },

    async findEligibleForReminder(cutoffBefore: Date) {
      const rows = await prisma.conversation.findMany({
        where: {
          reminderSent: false,
          optedOut: false,
          humanTakeover: false,
          status: { in: ["pending", "active", "awaiting_confirmation"] },
          lastMessageAt: { lte: cutoffBefore },
          messages: {
            none: { sender: "customer" },
          },
          shipment: {
            brand: { reminderEnabled: true },
          },
        },
        include: {
          shipment: { include: { brand: true } },
        },
        take: 100,
      });
      return rows.map((r) => ({
        ...mapConversation(r),
        shipment: { ...mapShipment(r.shipment), brand: r.shipment.brand },
      }));
    },

    async addMessage(input): Promise<MessageRecord> {
      const r = await prisma.message.create({
        data: {
          conversationId: input.conversationId,
          sender: input.sender,
          messageText: input.messageText,
          language: input.language,
          intent: input.intent ?? null,
          metadata: input.metadata
            ? (input.metadata as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
      });
      return { ...r, metadata: mapJsonObj(r.metadata) };
    },

    async getMessages(conversationId: string, includeInternal = false): Promise<MessageRecord[]> {
      const rows = await prisma.message.findMany({
        where: { conversationId },
        orderBy: { createdAt: "asc" },
      });
      return rows
        .map((r) => ({ ...r, metadata: mapJsonObj(r.metadata) }))
        .filter((m) => (includeInternal ? true : m.metadata?.internal !== true));
    },

    async addShipmentEvent(input): Promise<ShipmentEventRecord> {
      const r = await prisma.shipmentEvent.create({
        data: {
          shipmentId: input.shipmentId,
          eventType: input.eventType,
          description: input.description,
          metadata: input.metadata
            ? (input.metadata as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
      });
      return { ...r, metadata: mapJsonObj(r.metadata) };
    },

    async getShipmentEvents(shipmentId: string): Promise<ShipmentEventRecord[]> {
      const rows = await prisma.shipmentEvent.findMany({
        where: { shipmentId },
        orderBy: { createdAt: "asc" },
      });
      return rows.map((r) => ({ ...r, metadata: mapJsonObj(r.metadata) }));
    },

    async getRecoveryActionByKey(idempotencyKey: string): Promise<RecoveryActionRecord | null> {
      const r = await prisma.recoveryAction.findUnique({ where: { idempotencyKey } });
      if (!r) return null;
      return {
        ...r,
        payload: mapJsonObj(r.payload) ?? {},
        tmsResponse: mapJsonObj(r.tmsResponse),
      };
    },

    async listRecoveryActionsForShipment(shipmentId: string): Promise<RecoveryActionRecord[]> {
      const rows = await prisma.recoveryAction.findMany({
        where: { shipmentId },
        orderBy: { createdAt: "desc" },
      });
      return rows.map((r) => ({
        ...r,
        payload: mapJsonObj(r.payload) ?? {},
        tmsResponse: mapJsonObj(r.tmsResponse),
      }));
    },

    async createRecoveryAction(input): Promise<RecoveryActionRecord> {
      const r = await prisma.recoveryAction.create({
        data: {
          shipmentId: input.shipmentId,
          conversationId: input.conversationId ?? null,
          actionType: input.actionType,
          idempotencyKey: input.idempotencyKey,
          payload: input.payload as unknown as Prisma.InputJsonValue,
          status: input.status ?? "pending",
        },
      });
      return {
        ...r,
        payload: mapJsonObj(r.payload) ?? {},
        tmsResponse: mapJsonObj(r.tmsResponse),
      };
    },

    async updateRecoveryAction(id, patch): Promise<RecoveryActionRecord> {
      const data: Prisma.RecoveryActionUpdateInput = {};
      if (patch.status !== undefined) data.status = patch.status;
      if (patch.attempts !== undefined) data.attempts = patch.attempts;
      if (patch.tmsResponse !== undefined) {
        data.tmsResponse = patch.tmsResponse
          ? (patch.tmsResponse as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull;
      }
      if (patch.errorMessage !== undefined) data.errorMessage = patch.errorMessage;
      if (patch.reconciledAt !== undefined) data.reconciledAt = patch.reconciledAt;
      const r = await prisma.recoveryAction.update({ where: { id }, data });
      return {
        ...r,
        payload: mapJsonObj(r.payload) ?? {},
        tmsResponse: mapJsonObj(r.tmsResponse),
      };
    },

    async upsertCustomerOutcome(input): Promise<CustomerOutcomeRecord> {
      const existing = await prisma.customerOutcome.findFirst({
        where: {
          shipmentId: input.shipmentId,
          outcomeType: input.outcomeType,
        },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        return prisma.customerOutcome.update({
          where: { id: existing.id },
          data: {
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
          },
        });
      }
      return prisma.customerOutcome.create({
        data: {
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
        },
      });
    },

    async createEvaluationRun(input): Promise<EvaluationRunRecord> {
      const r = await prisma.evaluationRun.create({
        data: {
          mode: input.mode,
          totalCases: input.totalCases,
          passedCases: input.passedCases,
          failedCases: input.failedCases,
          outcomeAccuracy: input.outcomeAccuracy,
          languageAccuracy: input.languageAccuracy,
          estimatedCostInr: input.estimatedCostInr,
          results: input.results as unknown as Prisma.InputJsonValue,
        },
      });
      return { ...r, results: mapJsonObj(r.results) ?? {} };
    },

    async listEvaluationRuns(limit = 20): Promise<EvaluationRunRecord[]> {
      const rows = await prisma.evaluationRun.findMany({
        orderBy: { createdAt: "desc" },
        take: limit,
      });
      return rows.map((r) => ({ ...r, results: mapJsonObj(r.results) ?? {} }));
    },

    async getSyncState(): Promise<TmsSyncStateRecord> {
      return prisma.tmsSyncState.upsert({
        where: { id: "default" },
        create: { id: "default", lastPage: 0, totalSynced: 0, status: "idle" },
        update: {},
      });
    },

    async updateSyncState(patch): Promise<TmsSyncStateRecord> {
      return prisma.tmsSyncState.upsert({
        where: { id: "default" },
        create: {
          id: "default",
          lastPage: patch.lastPage ?? 0,
          totalSynced: patch.totalSynced ?? 0,
          lastSyncedAt: patch.lastSyncedAt ?? null,
          status: patch.status ?? "idle",
          errorMessage: patch.errorMessage ?? null,
        },
        update: patch,
      });
    },
  };
}
