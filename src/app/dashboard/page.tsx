"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BellRing,
  CheckCircle2,
  Clock,
  Info,
  MessageSquare,
  Package,
  RefreshCw,
  TrendingUp,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/card";
import { LanguageBadge, SourceBadge, StatusBadge } from "@/components/ui/status-badges";
import { formatCurrencyInr, formatRelativeTime, humanizeReason } from "@/lib/utils/cn";
import type { AnalyticsScope, AnalyticsSummary } from "@/services/analytics/metrics";

interface RecentShipment {
  id: string;
  awb: string;
  orderId: string;
  customerName: string;
  ndrReason: string;
  deliveryStatus: string;
  source: string;
  updatedAt: string;
  brand: { brandName: string };
  latestConversation: {
    id: string;
    status: string;
    detectedLanguage: string;
  } | null;
}

export default function DashboardOverviewPage() {
  const [scope, setScope] = useState<AnalyticsScope>("operational");
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [shipments, setShipments] = useState<RecentShipment[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [reminding, setReminding] = useState(false);

  const loadData = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const shipmentSource = scope === "live_tms" ? "tms_sync" : scope;
      const [aRes, sRes] = await Promise.all([
        fetch(`/api/analytics?scope=${scope}`),
        fetch(`/api/shipments?page=1&pageSize=8&source=${shipmentSource}`),
      ]);
      if (!aRes.ok || !sRes.ok) {
        const errBody = await (aRes.ok ? sRes : aRes).json().catch(() => ({}));
        throw new Error(errBody.error || "Failed to load dashboard data");
      }
      const aData = (await aRes.json()) as AnalyticsSummary;
      const sData = await sRes.json();
      setAnalytics(aData);
      setShipments(sData.items || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSyncTms() {
    setSyncing(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/sync/tms?pages=2", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "TMS sync failed");
      setActionMsg(`Synced ${data.fetched} events (${data.created} new) from TMS.`);
      await loadData();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Sync failed");
    } finally {
      setSyncing(false);
    }
  }

  async function handleProcessReminders() {
    setReminding(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/reminders/process", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Reminder processing failed");
      setActionMsg(`Reminders checked: ${data.checked}, sent: ${data.sent}.`);
      await loadData();
    } catch (err) {
      setActionMsg(err instanceof Error ? err.message : "Reminder job failed");
    } finally {
      setReminding(false);
    }
  }

  const kpis = analytics?.kpis;
  const sc = analytics?.sourceCounts;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#172B4D] tracking-tight">
            NDR Operations Overview
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
            Metrics calculated from database records. Evaluation test traffic is separated from
            operational KPIs by default.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Metrics data scope"
            value={scope}
            onChange={(e) => setScope(e.target.value as AnalyticsScope)}
            className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#172B4D]"
          >
            <option value="operational">Operational (excl. eval tests)</option>
            <option value="live_tms">Live TMS only</option>
            <option value="pilot_import">Imported pilot dataset only</option>
            <option value="all">All records (incl. eval tests)</option>
          </select>
          <Button variant="secondary" size="sm" onClick={handleProcessReminders} disabled={reminding}>
            <BellRing className="h-3.5 w-3.5" />
            {reminding ? "Checking..." : "Send Due Reminders"}
          </Button>
          <Button size="sm" onClick={handleSyncTms} disabled={syncing}>
            <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
            {syncing ? "Syncing TMS..." : "Sync TMS NDRs"}
          </Button>
        </div>
      </div>

      {sc && (
        <div className="rounded-md border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs text-[#475569] flex flex-wrap items-center gap-x-5 gap-y-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#172B4D]">
            <Info className="h-3.5 w-3.5 text-[#2563EB]" />
            Data provenance:
          </span>
          <span className="tabular-nums">Live TMS: {sc.liveTms + sc.webhook}</span>
          <span className="tabular-nums">Pilot dataset records: {sc.pilotDataset}</span>
          <span className="tabular-nums">
            Evaluation test records: {sc.evaluationTest}
            {sc.excludedEvaluationRecords > 0 ? " (excluded above)" : ""}
          </span>
        </div>
      )}

      {actionMsg && (
        <div className="rounded-md border border-[#2563EB]/25 bg-[#EFF6FF] px-3.5 py-2.5 text-xs text-[#1D4ED8] flex items-center justify-between">
          <span>{actionMsg}</span>
          <button onClick={() => setActionMsg(null)} className="font-medium hover:underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#DC2626] flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {[
          {
            label: "Total NDR Shipments",
            value: kpis ? (kpis.totalNdr > 0 ? kpis.totalNdr.toLocaleString("en-IN") : "Insufficient data") : "Not yet available",
            sub: kpis ? `${kpis.humanRequired} flagged for human desk` : "",
            icon: Package,
          },
          {
            label: "Customers Contacted",
            value: kpis ? kpis.customersContacted.toLocaleString("en-IN") : "Not yet available",
            sub: kpis ? `${kpis.optedOut} opted out (STOP)` : "",
            icon: MessageSquare,
          },
          {
            label: "Successfully Resolved",
            value: kpis ? kpis.successfullyResolved.toLocaleString("en-IN") : "Not yet available",
            sub: kpis ? `${kpis.rtoConfirmed} confirmed RTO` : "",
            icon: CheckCircle2,
          },
          {
            label: "Rescued Shipments",
            value: kpis ? kpis.rescuedShipments.toLocaleString("en-IN") : "Not yet available",
            sub: "Re-attempt, address fix, or prepaid",
            icon: TrendingUp,
          },
          {
            label: "Rescue Percentage",
            value: kpis && kpis.rescuePercentage !== null ? `${kpis.rescuePercentage}%` : "Insufficient data",
            sub: kpis && kpis.rtoPercentage !== null ? `RTO rate: ${kpis.rtoPercentage}%` : "Requires contacted shipments",
            icon: ArrowUpRight,
          },
          {
            label: "Avg Time to Resolution",
            value:
              kpis && kpis.avgResolutionTimeMinutes !== null
                ? `${kpis.avgResolutionTimeMinutes} min`
                : "Not yet available",
            sub:
              kpis && kpis.estimatedCostPerRescuedInr !== null
                ? `Est. LLM cost/rescue: ${formatCurrencyInr(kpis.estimatedCostPerRescuedInr)}`
                : "Est. LLM cost/rescue: Insufficient data",
            icon: Clock,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Card key={card.label}>
              <CardContent className="p-4">
                {loading ? (
                  <div className="space-y-2">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-7 w-20" />
                    <Skeleton className="h-3 w-36" />
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-[#475569]">{card.label}</div>
                      <div className="text-2xl font-semibold text-[#172B4D] tabular-nums mt-1">
                        {card.value}
                      </div>
                      <div className="text-[11px] text-[#475569] mt-1">{card.sub}</div>
                    </div>
                    <div className="rounded bg-[#F1F5F9] p-2 text-[#475569]">
                      <Icon className="h-4 w-4" />
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Failure Reasons Breakdown</CardTitle>
            <CardDescription>Distribution across selected database scope</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : !analytics || analytics.failureReasons.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#475569]">
                Insufficient data. Sync TMS NDR events or import the pilot dataset.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={analytics.failureReasons.map((r) => ({
                    name: humanizeReason(r.reason),
                    count: r.count,
                  }))}
                  layout="vertical"
                  margin={{ left: 20, right: 16 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                  <XAxis type="number" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={145}
                    tick={{ fontSize: 11, fill: "#172B4D" }}
                  />
                  <Tooltip />
                  <Bar dataKey="count" fill="#2563EB" radius={[0, 3, 3, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Language Distribution</CardTitle>
            <CardDescription>Detected conversation and preference languages</CardDescription>
          </CardHeader>
          <CardContent className="h-64">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : !analytics || analytics.languageDistribution.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#475569]">
                Not yet available.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={analytics.languageDistribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="language" tick={{ fontSize: 11, fill: "#172B4D" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Bar dataKey="count" fill="#172B4D" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Recent NDR Shipments</CardTitle>
            <CardDescription>Latest records in selected scope</CardDescription>
          </div>
          <Link
            href="/dashboard/shipments"
            className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8]"
          >
            View all shipments
          </Link>
        </CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-5 py-2.5 font-medium">AWB</th>
                <th className="px-4 py-2.5 font-medium">Brand</th>
                <th className="px-4 py-2.5 font-medium">Source</th>
                <th className="px-4 py-2.5 font-medium">NDR Reason</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium">Language</th>
                <th className="px-4 py-2.5 font-medium">Updated</th>
                <th className="px-5 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-6 text-center text-[#475569]">
                    Loading shipments...
                  </td>
                </tr>
              ) : shipments.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-[#475569]">
                    No shipments found in this scope. Run{" "}
                    <code className="font-mono bg-[#F1F5F9] px-1.5 py-0.5 rounded">
                      npm run import:dataset
                    </code>{" "}
                    or click Sync TMS NDRs.
                  </td>
                </tr>
              ) : (
                shipments.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-5 py-3 font-mono font-medium text-[#172B4D]">{s.awb}</td>
                    <td className="px-4 py-3 text-[#172B4D]">{s.brand.brandName}</td>
                    <td className="px-4 py-3">
                      <SourceBadge source={s.source} />
                    </td>
                    <td className="px-4 py-3 text-[#475569]">{humanizeReason(s.ndrReason)}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={s.deliveryStatus} />
                    </td>
                    <td className="px-4 py-3">
                      {s.latestConversation ? (
                        <LanguageBadge lang={s.latestConversation.detectedLanguage} />
                      ) : (
                        <span className="text-[#475569]">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-[#475569] tabular-nums">
                      {formatRelativeTime(s.updatedAt)}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <Link
                        href={`/dashboard/shipments/${s.id}`}
                        className="text-[#2563EB] hover:text-[#1D4ED8] font-medium"
                      >
                        Inspect
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
