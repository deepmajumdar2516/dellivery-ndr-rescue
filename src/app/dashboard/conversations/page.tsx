"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, Input } from "@/components/ui/card";
import { LanguageBadge, SourceBadge, StatusBadge } from "@/components/ui/status-badges";
import { formatRelativeTime } from "@/lib/utils/cn";

interface ConvRow {
  id: string;
  status: string;
  detectedLanguage: string;
  currentIntent: string | null;
  humanTakeover: boolean;
  optedOut: boolean;
  reminderSent: boolean;
  messageCount: number;
  lastMessageAt: string;
  shipment: {
    id: string;
    awb: string;
    source: string;
    customerName: string;
    brand: { brandName: string };
  };
  lastMessage: { messageText: string } | null;
}

const STATUS_TABS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "awaiting_confirmation", label: "Awaiting Confirm" },
  { key: "human_required", label: "Human Required" },
  { key: "closed_abusive", label: "Abuse Flagged" },
  { key: "opted_out", label: "Opted Out" },
  { key: "resolved", label: "Resolved" },
];

export default function ConversationsPage() {
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [items, setItems] = useState<ConvRow[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ status });
      if (search.trim()) qs.set("search", search.trim());
      const res = await fetch(`/api/conversations?${qs.toString()}`);
      const d = await res.json();
      setItems(d.items || []);
    } finally {
      setLoading(false);
    }
  }, [status, search]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#172B4D] tracking-tight">Conversations</h1>
          <p className="text-xs text-[#475569] mt-0.5">
            Monitor automated recovery chats, human takeovers, reminders, and opt-outs.
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by AWB or customer..."
            className="pl-8 h-8 text-xs"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setStatus(t.key)}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border cursor-pointer ${
              status === t.key
                ? "bg-[#2563EB] text-white border-[#2563EB]"
                : "bg-white text-[#475569] border-[#E2E8F0] hover:bg-[#F8FAFC]"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="divide-y divide-[#E2E8F0]">
          {loading ? (
            <div className="p-8 text-center text-xs text-[#475569]">Loading conversations...</div>
          ) : items.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#475569]">
              No conversations found. Start one from the{" "}
              <Link href="/dashboard/shipments" className="text-[#2563EB] underline">
                Shipments
              </Link>{" "}
              page.
            </div>
          ) : (
            items.map((c) => (
              <div
                key={c.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-[#F8FAFC]"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-[#172B4D]">
                      {c.shipment.awb}
                    </span>
                    <span className="text-xs text-[#475569]">
                      {c.shipment.customerName} | {c.shipment.brand.brandName}
                    </span>
                    <SourceBadge source={c.shipment.source} />
                    <StatusBadge status={c.status} />
                    <LanguageBadge lang={c.detectedLanguage} />
                    {c.humanTakeover && (
                      <span className="text-[10px] font-medium text-[#B45309] bg-[#D97706]/10 border border-[#D97706]/30 rounded px-1.5 py-0.5">
                        Human Takeover
                      </span>
                    )}
                    {c.reminderSent && (
                      <span className="text-[10px] text-[#475569] bg-[#F1F5F9] rounded px-1.5 py-0.5">
                        1/1 Reminder Sent
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-[#475569] truncate max-w-2xl">
                    {c.lastMessage?.messageText || "No messages"}
                  </div>
                  <div className="text-[11px] text-[#475569]">
                    {c.messageCount} messages | Intent: {c.currentIntent || "None"} |{" "}
                    {formatRelativeTime(c.lastMessageAt)}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link href={`/dashboard/shipments/${c.shipment.id}`}>
                    <Button size="sm" variant="secondary">
                      Manage
                    </Button>
                  </Link>
                  <Link href={`/chat/${c.id}`}>
                    <Button size="sm" variant="outline">
                      <ExternalLink className="h-3 w-3" />
                      Chat UI
                    </Button>
                  </Link>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
