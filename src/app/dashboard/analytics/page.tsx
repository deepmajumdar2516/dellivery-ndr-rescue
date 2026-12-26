"use client";

import { useEffect, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Skeleton } from "@/components/ui/card";
import { formatCurrencyInr, humanizeReason } from "@/lib/utils/cn";
import type { AnalyticsScope, AnalyticsSummary } from "@/services/analytics/metrics";

const COLORS = ["#2563EB", "#172B4D", "#15803D", "#D97706", "#64748B"];

export default function AnalyticsPage() {
  const [scope, setScope] = useState<AnalyticsScope>("operational");
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/analytics?scope=${scope}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Failed to load analytics");
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Error"))
      .finally(() => setLoading(false));
  }, [scope]);

  const k = data?.kpis;
  const sc = data?.sourceCounts;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#172B4D] tracking-tight">Analytics</h1>
          <p className="text-xs text-[#475569] mt-0.5">
            Recovery metrics computed from persisted database records. Test evaluation records are
            excluded by default.
          </p>
        </div>
        <select
          aria-label="Analytics data scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as AnalyticsScope)}
          className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#172B4D]"
        >
          <option value="operational">Operational (excl. eval tests)</option>
          <option value="live_tms">Live TMS only</option>
          <option value="pilot_import">Imported pilot dataset only</option>
          <option value="all">All records (incl. eval tests)</option>
        </select>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {sc && (
        <div className="rounded-md border border-[#E2E8F0] bg-white px-4 py-2.5 text-xs text-[#475569]">
          <strong className="text-[#172B4D]">Source breakdown:</strong> Live TMS ({sc.liveTms + sc.webhook}),
          Pilot dataset records ({sc.pilotDataset}), Evaluation tests ({sc.evaluationTest}
          {sc.excludedEvaluationRecords > 0 ? ", excluded from metrics" : ""}).
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Total NDR Cases",
            value: k ? (k.totalNdr > 0 ? k.totalNdr.toLocaleString("en-IN") : "Insufficient data") : "Not yet available",
          },
          {
            label: "Rescue Rate",
            value: k && k.rescuePercentage !== null ? `${k.rescuePercentage}%` : "Insufficient data",
          },
          {
            label: "RTO Rate",
            value: k && k.rtoPercentage !== null ? `${k.rtoPercentage}%` : "Insufficient data",
          },
          {
            label: "Est. LLM Cost / Rescue",
            value:
              k && k.estimatedCostPerRescuedInr !== null
                ? formatCurrencyInr(k.estimatedCostPerRescuedInr)
                : "Not yet available",
          },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-4">
              <div className="text-xs text-[#475569]">{item.label}</div>
              <div className="text-xl font-semibold tabular-nums text-[#172B4D] mt-1">
                {loading ? <Skeleton className="h-7 w-24" /> : item.value}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {k && (
        <div className="rounded-md border border-[#E2E8F0] bg-white px-4 py-2.5 text-[11px] text-[#475569]">
          <strong className="text-[#172B4D]">Cost Note:</strong> {k.costNote} Recorded LLM calls:{" "}
          <span className="font-mono">{k.llmCallsRecorded}</span>. Total estimated LLM spend:{" "}
          <span className="font-mono">{formatCurrencyInr(k.estimatedTotalCostInr)}</span>.
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle>Daily NDR and Recovery Trends</CardTitle>
            <CardDescription>NDR volume vs rescued and RTO outcomes by date (IST)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : !data || data.dailyTrends.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#475569]">
                Insufficient data.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.dailyTrends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#475569" }} />
                  <YAxis tick={{ fontSize: 11, fill: "#475569" }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Area
                    type="monotone"
                    dataKey="ndr"
                    name="NDR Events"
                    stroke="#475569"
                    fill="#CBD5E1"
                    fillOpacity={0.3}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="rescued"
                    name="Rescued"
                    stroke="#15803D"
                    fill="#86EFAC"
                    fillOpacity={0.35}
                    isAnimationActive={false}
                  />
                  <Area
                    type="monotone"
                    dataKey="rto"
                    name="RTO"
                    stroke="#DC2626"
                    fill="#FCA5A5"
                    fillOpacity={0.3}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle>Language Distribution</CardTitle>
            <CardDescription>Share across selected NDR records</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {loading ? (
              <Skeleton className="h-full w-full" />
            ) : !data || data.languageDistribution.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[#475569]">
                Insufficient data.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data.languageDistribution}
                    dataKey="count"
                    nameKey="language"
                    innerRadius={48}
                    outerRadius={82}
                    paddingAngle={2}
                    isAnimationActive={false}
                  >
                    {data.languageDistribution.map((_, idx) => (
                      <Cell key={idx} fill={COLORS[idx % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Failure Reasons</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {data && data.failureReasons.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.failureReasons.map((r) => ({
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
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#475569]">
                Insufficient data.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6">
          <CardHeader>
            <CardTitle>Brand Breakdown</CardTitle>
            <CardDescription>NDR volume and rescue rate per brand</CardDescription>
          </CardHeader>
          <div className="overflow-x-auto max-h-64">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                <tr>
                  <th className="px-4 py-2 font-medium">Brand</th>
                  <th className="px-3 py-2 font-medium text-right">NDRs</th>
                  <th className="px-3 py-2 font-medium text-right">Rescued</th>
                  <th className="px-3 py-2 font-medium text-right">RTO</th>
                  <th className="px-4 py-2 font-medium text-right">Rescue %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {!data || data.brandBreakdown.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-[#475569]">
                      Insufficient data.
                    </td>
                  </tr>
                ) : (
                  data.brandBreakdown.map((b) => (
                    <tr key={b.brand}>
                      <td className="px-4 py-2 font-medium text-[#172B4D]">{b.brand}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{b.total}</td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#15803D]">
                        {b.rescued}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums text-[#DC2626]">{b.rto}</td>
                      <td className="px-4 py-2 text-right tabular-nums font-medium">
                        {b.rescueRate !== null ? `${b.rescueRate}%` : "N/A"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
