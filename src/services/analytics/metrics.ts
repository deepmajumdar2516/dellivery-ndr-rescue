import type { Repository } from "@/lib/database/repository";
import { toIstDateString } from "@/lib/utils/dates";

const RESCUED_STATUSES = new Set(["REATTEMPT_SCHEDULED", "ADDRESS_UPDATED", "PREPAID_PENDING"]);

export type AnalyticsScope = "operational" | "live_tms" | "pilot_import" | "all";

export interface AnalyticsSummary {
  scope: AnalyticsScope;
  sourceCounts: {
    liveTms: number;
    pilotDataset: number;
    webhook: number;
    evaluationTest: number;
    includedInMetrics: number;
    excludedEvaluationRecords: number;
  };
  kpis: {
    totalNdr: number;
    customersContacted: number;
    successfullyResolved: number;
    rescuedShipments: number;
    rtoConfirmed: number;
    optedOut: number;
    humanRequired: number;
    rescuePercentage: number | null;
    rtoPercentage: number | null;
    avgResolutionTimeMinutes: number | null;
    llmCallsRecorded: number;
    estimatedTotalCostInr: number;
    estimatedCostPerRescuedInr: number | null;
    costNote: string;
  };
  failureReasons: Array<{ reason: string; count: number }>;
  languageDistribution: Array<{ language: string; count: number }>;
  dailyTrends: Array<{ date: string; ndr: number; rescued: number; rto: number }>;
  brandBreakdown: Array<{
    brand: string;
    total: number;
    rescued: number;
    rto: number;
    rescueRate: number | null;
  }>;
}

/**
 * Computes all operational KPIs and chart series exclusively from live database records.
 * By default (scope="operational"), evaluation API test records (source="eval_api")
 * are excluded so automated test traffic never skews operational metrics.
 * Returns null for percentages/averages when denominators have insufficient data.
 */
export async function computeAnalytics(
  repo: Repository,
  scope: AnalyticsScope = "operational"
): Promise<AnalyticsSummary> {
  const allRows = await repo.getAllShipmentsForAnalytics();

  let liveTms = 0;
  let pilotDataset = 0;
  let webhook = 0;
  let evaluationTest = 0;
  for (const { shipment } of allRows) {
    if (shipment.source === "tms_sync") liveTms += 1;
    else if (shipment.source === "pilot_import") pilotDataset += 1;
    else if (shipment.source === "webhook") webhook += 1;
    else if (shipment.source === "eval_api") evaluationTest += 1;
  }

  const rows = allRows.filter(({ shipment }) => {
    if (scope === "all") return true;
    if (scope === "live_tms") return shipment.source === "tms_sync" || shipment.source === "webhook";
    if (scope === "pilot_import") return shipment.source === "pilot_import";
    return shipment.source !== "eval_api";
  });

  const excludedEvaluationRecords = scope === "all" ? 0 : evaluationTest;

  const totalNdr = rows.length;
  let customersContacted = 0;
  let successfullyResolved = 0;
  let rescuedShipments = 0;
  let rtoConfirmed = 0;
  let optedOut = 0;
  let humanRequired = 0;
  let totalCostInr = 0;
  let llmCallsRecorded = 0;
  const resolutionMinutes: number[] = [];

  const reasonCounts = new Map<string, number>();
  const langCounts = new Map<string, number>();
  const dailyMap = new Map<string, { ndr: number; rescued: number; rto: number }>();
  const brandMap = new Map<string, { total: number; rescued: number; rto: number }>();

  for (const { shipment, latestConversation } of rows) {
    reasonCounts.set(shipment.ndrReason, (reasonCounts.get(shipment.ndrReason) ?? 0) + 1);

    const bKey = shipment.brand.brandName;
    const bStats = brandMap.get(bKey) ?? { total: 0, rescued: 0, rto: 0 };
    bStats.total += 1;

    const dateKey = toIstDateString(shipment.attemptedAt ?? shipment.createdAt);
    const dayStats = dailyMap.get(dateKey) ?? { ndr: 0, rescued: 0, rto: 0 };
    dayStats.ndr += 1;

    const isRescued = RESCUED_STATUSES.has(shipment.deliveryStatus);
    const isRto = shipment.deliveryStatus === "RTO_CONFIRMED";

    if (isRescued) {
      rescuedShipments += 1;
      dayStats.rescued += 1;
      bStats.rescued += 1;
    }
    if (isRto) {
      rtoConfirmed += 1;
      dayStats.rto += 1;
      bStats.rto += 1;
    }

    if (latestConversation) {
      customersContacted += 1;
      totalCostInr += latestConversation.estimatedCostInr || 0;
      if (latestConversation.totalInputTokens > 0 || latestConversation.totalOutputTokens > 0) {
        llmCallsRecorded += 1;
      }
      const lang = latestConversation.detectedLanguage || "en";
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);

      if (["resolved", "rto_confirmed", "opted_out"].includes(latestConversation.status)) {
        successfullyResolved += 1;
      }
      if (latestConversation.optedOut || latestConversation.status === "opted_out") {
        optedOut += 1;
      }
      if (
        latestConversation.humanTakeover ||
        ["human_required", "closed_abusive"].includes(latestConversation.status)
      ) {
        humanRequired += 1;
      }
      if (latestConversation.resolvedAt) {
        const diffMin =
          (latestConversation.resolvedAt.getTime() - latestConversation.startedAt.getTime()) / 60000;
        if (diffMin >= 0) resolutionMinutes.push(diffMin);
      }
    } else if (shipment.preferredLanguage) {
      langCounts.set(
        shipment.preferredLanguage,
        (langCounts.get(shipment.preferredLanguage) ?? 0) + 1
      );
    } else {
      langCounts.set("unknown", (langCounts.get("unknown") ?? 0) + 1);
    }

    dailyMap.set(dateKey, dayStats);
    brandMap.set(bKey, bStats);
  }

  const rescuePercentage =
    totalNdr > 0 && customersContacted > 0
      ? Number(((rescuedShipments / totalNdr) * 100).toFixed(1))
      : null;
  const rtoPercentage =
    totalNdr > 0 && customersContacted > 0
      ? Number(((rtoConfirmed / totalNdr) * 100).toFixed(1))
      : null;
  const avgResolutionTimeMinutes =
    resolutionMinutes.length > 0
      ? Number(
          (
            resolutionMinutes.reduce((acc, v) => acc + v, 0) / resolutionMinutes.length
          ).toFixed(1)
        )
      : null;

  return {
    scope,
    sourceCounts: {
      liveTms,
      pilotDataset,
      webhook,
      evaluationTest,
      includedInMetrics: totalNdr,
      excludedEvaluationRecords,
    },
    kpis: {
      totalNdr,
      customersContacted,
      successfullyResolved,
      rescuedShipments,
      rtoConfirmed,
      optedOut,
      humanRequired,
      rescuePercentage,
      rtoPercentage,
      avgResolutionTimeMinutes,
      llmCallsRecorded,
      estimatedTotalCostInr: Number(totalCostInr.toFixed(4)),
      estimatedCostPerRescuedInr:
        rescuedShipments > 0 ? Number((totalCostInr / rescuedShipments).toFixed(4)) : null,
      costNote:
        llmCallsRecorded > 0
          ? "Estimated from recorded LLM token usage and configured INR per 1M token rates (not billed spend)."
          : "No external LLM token usage recorded yet. Deterministic rule turns incur zero API cost.",
    },
    failureReasons: [...reasonCounts.entries()]
      .map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count),
    languageDistribution: [...langCounts.entries()]
      .map(([language, count]) => ({ language, count }))
      .sort((a, b) => b.count - a.count),
    dailyTrends: [...dailyMap.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, stats]) => ({ date, ...stats })),
    brandBreakdown: [...brandMap.entries()]
      .map(([brand, stats]) => ({
        brand,
        ...stats,
        rescueRate:
          stats.total > 0 && customersContacted > 0
            ? Number(((stats.rescued / stats.total) * 100).toFixed(1))
            : null,
      }))
      .sort((a, b) => b.total - a.total),
  };
}
