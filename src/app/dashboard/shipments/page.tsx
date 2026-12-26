"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, MessageSquarePlus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/card";
import { SourceBadge, StatusBadge } from "@/components/ui/status-badges";
import { formatRelativeTime, humanizeReason } from "@/lib/utils/cn";

const FILTERS = [
  { key: "all", label: "All Shipments" },
  { key: "pending", label: "Pending" },
  { key: "contacted", label: "Contacted" },
  { key: "resolved", label: "Resolved" },
  { key: "rescued", label: "Rescued" },
  { key: "rto_confirmed", label: "RTO Confirmed" },
  { key: "human_required", label: "Human Intervention" },
] as const;

interface ShipmentRow {
  id: string;
  awb: string;
  orderId: string;
  customerName: string;
  maskedPhone: string;
  ndrReason: string;
  deliveryStatus: string;
  source: string;
  updatedAt: string;
  brand: { brandName: string };
  latestConversation: { id: string; status: string } | null;
}

export default function ShipmentsPage() {
  const router = useRouter();
  const [filter, setFilter] = useState<string>("all");
  const [source, setSource] = useState<string>("operational");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<ShipmentRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        filter,
        source,
        page: String(page),
        pageSize: "20",
      });
      if (query.trim()) qs.set("search", query.trim());
      const res = await fetch(`/api/shipments?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load shipments");
      setItems(data.items || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error loading shipments");
    } finally {
      setLoading(false);
    }
  }, [filter, source, page, query]);

  useEffect(() => {
    load();
  }, [load]);

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setPage(1);
    setQuery(search);
  }

  async function handleStartChat(shipmentId: string) {
    setStartingId(shipmentId);
    try {
      const res = await fetch("/api/conversations/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipmentId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to start chat");
      router.push(`/chat/${data.conversation.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start chat");
    } finally {
      setStartingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#172B4D] tracking-tight">Shipments</h1>
          <p className="text-xs text-[#475569] mt-0.5 tabular-nums">
            {total.toLocaleString("en-IN")} matching shipments in selected scope
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <select
            aria-label="Filter by data source"
            value={source}
            onChange={(e) => {
              setSource(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#172B4D]"
          >
            <option value="operational">Operational (excl. eval tests)</option>
            <option value="tms_sync">Live TMS Sync</option>
            <option value="pilot_import">Pilot Dataset</option>
            <option value="eval_api">Evaluation Tests Only</option>
            <option value="all">All Sources</option>
          </select>

          <form onSubmit={handleSearch} className="flex items-center gap-2 sm:w-72">
            <div className="relative flex-1">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search AWB, Order ID, customer..."
                className="pl-8 h-8 text-xs"
              />
            </div>
            <Button type="submit" size="sm" variant="secondary">
              Search
            </Button>
          </form>
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => {
              setFilter(f.key);
              setPage(1);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
              filter === f.key
                ? "bg-[#2563EB] text-white border-[#2563EB]"
                : "bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      <Card>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
              <tr>
                <th className="px-4 py-2.5 font-medium">AWB</th>
                <th className="px-3 py-2.5 font-medium">Order ID</th>
                <th className="px-3 py-2.5 font-medium">Brand</th>
                <th className="px-3 py-2.5 font-medium">Source</th>
                <th className="px-3 py-2.5 font-medium">NDR Reason</th>
                <th className="px-3 py-2.5 font-medium">Customer</th>
                <th className="px-3 py-2.5 font-medium">Delivery Status</th>
                <th className="px-3 py-2.5 font-medium">Conversation</th>
                <th className="px-3 py-2.5 font-medium">Updated</th>
                <th className="px-4 py-2.5 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-[#475569]">
                    Loading shipments...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-[#475569]">
                    No shipments match the selected filter and source scope.
                  </td>
                </tr>
              ) : (
                items.map((s) => (
                  <tr key={s.id} className="hover:bg-[#F8FAFC]">
                    <td className="px-4 py-3 font-mono font-medium text-[#172B4D]">{s.awb}</td>
                    <td className="px-3 py-3 font-mono text-[#475569]">{s.orderId}</td>
                    <td className="px-3 py-3 text-[#172B4D]">{s.brand.brandName}</td>
                    <td className="px-3 py-3">
                      <SourceBadge source={s.source} />
                    </td>
                    <td className="px-3 py-3 text-[#475569]">{humanizeReason(s.ndrReason)}</td>
                    <td className="px-3 py-3">
                      <div className="text-[#172B4D]">{s.customerName}</div>
                      <div className="text-[11px] font-mono text-[#475569]">{s.maskedPhone}</div>
                    </td>
                    <td className="px-3 py-3">
                      <StatusBadge status={s.deliveryStatus} />
                    </td>
                    <td className="px-3 py-3">
                      {s.latestConversation ? (
                        <StatusBadge status={s.latestConversation.status} />
                      ) : (
                        <span className="text-[#475569]">Not contacted</span>
                      )}
                    </td>
                    <td className="px-3 py-3 text-[#475569] tabular-nums">
                      {formatRelativeTime(s.updatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <Link
                          href={`/dashboard/shipments/${s.id}`}
                          className="text-[#2563EB] hover:text-[#1D4ED8] font-medium"
                        >
                          Details
                        </Link>
                        {s.latestConversation ? (
                          <Link
                            href={`/chat/${s.latestConversation.id}`}
                            className="text-[#15803D] hover:underline font-medium"
                          >
                            Chat
                          </Link>
                        ) : (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 px-2 text-[11px]"
                            disabled={startingId === s.id}
                            onClick={() => handleStartChat(s.id)}
                          >
                            <MessageSquarePlus className="h-3 w-3" />
                            {startingId === s.id ? "..." : "Start Chat"}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between border-t border-[#E2E8F0] px-4 py-3 text-xs text-[#475569]">
          <span className="tabular-nums">
            Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
