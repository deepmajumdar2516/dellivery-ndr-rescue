"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Hand,
  MessageSquarePlus,
  Play,
  Send,
  ShieldAlert,
  StickyNote,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Textarea } from "@/components/ui/card";
import { LanguageBadge, SourceBadge, StatusBadge } from "@/components/ui/status-badges";
import { formatCurrencyInr, humanizeReason } from "@/lib/utils/cn";

interface ShipmentDetailPayload {
  id: string;
  awb: string;
  orderId: string;
  customerName: string;
  maskedPhone: string;
  deliveryAddress: string;
  landmark: string | null;
  pincode: string;
  city: string;
  ndrReason: string;
  courierRemark: string | null;
  deliveryStatus: string;
  source: string;
  attemptCount: number;
  paymentMode: string;
  codAmount: number;
  paymentLink: string | null;
  brand: { brandName: string };
  conversations: Array<{
    id: string;
    status: string;
    detectedLanguage: string;
    currentIntent: string | null;
    currentStep: string;
    reminderSent: boolean;
    optedOut: boolean;
    humanTakeover: boolean;
    takeoverBy: string | null;
    estimatedCostInr: number;
    messages: Array<{
      id: string;
      sender: string;
      messageText: string;
      language: string;
      intent: string | null;
      metadata: Record<string, unknown> | null;
      createdAt: string;
    }>;
  }>;
  events: Array<{
    id: string;
    eventType: string;
    description: string;
    createdAt: string;
  }>;
  recoveryActions: Array<{
    id: string;
    actionType: string;
    idempotencyKey: string;
    status: string;
    attempts: number;
    errorMessage: string | null;
    reconciledAt: string | null;
    updatedAt: string;
  }>;
  customerOutcomes: Array<{
    id: string;
    outcomeType: string;
    newDeliveryDate: string | null;
    newDeliverySlot: string | null;
    correctedAddress: string | null;
    correctedPincode: string | null;
    pincodeServiceable: boolean | null;
    landmark: string | null;
    prepaidRequested: boolean;
    paymentLink: string | null;
    confirmationStatus: string;
  }>;
}

export default function ShipmentDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const [data, setData] = useState<ShipmentDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [noteText, setNoteText] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch(`/api/shipments/${id}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Shipment not found");
      setData(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load shipment");
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const activeConv = data?.conversations[0] ?? null;

  async function startChat() {
    if (!data) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/conversations/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shipmentId: data.id }),
      });
      if (!res.ok) throw new Error("Could not start conversation");
      setNotice("Automated recovery conversation initiated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error starting chat");
    } finally {
      setBusy(false);
    }
  }

  async function handleTakeoverAction(action: "takeover" | "resume" | "manual_resolve") {
    if (!activeConv) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/conversations/${activeConv.id}/takeover`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, operatorName: "Ops Desk Agent" }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Action failed");
      setNotice(
        action === "takeover"
          ? "Human takeover active. Automated replies are paused."
          : action === "resume"
            ? "Automated replies resumed."
            : "Shipment marked manually resolved."
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update takeover");
    } finally {
      setBusy(false);
    }
  }

  async function sendOperatorMessage(internal: boolean) {
    if (!activeConv) return;
    const text = (internal ? noteText : replyText).trim();
    if (!text) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/conversations/${activeConv.id}/agent-message`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, internal, operatorName: "Ops Desk Agent" }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed to send message");
      if (internal) setNoteText("");
      else setReplyText("");
      setNotice(internal ? "Internal note saved." : "Manual reply sent to customer.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Message failed");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="py-12 text-center text-xs text-[#475569]">Loading shipment...</div>;
  }
  if (!data) {
    return (
      <div className="py-12 text-center space-y-3">
        <div className="text-sm text-[#DC2626]">{error || "Shipment not found"}</div>
        <Link href="/dashboard/shipments" className="text-xs text-[#2563EB] underline">
          Back to Shipments
        </Link>
      </div>
    );
  }

  const latestOutcome = data.customerOutcomes[0] ?? null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="space-y-1">
          <Link
            href="/dashboard/shipments"
            className="inline-flex items-center gap-1 text-xs text-[#475569] hover:text-[#2563EB]"
          >
            <ArrowLeft className="h-3 w-3" /> Back to Shipments
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold font-mono text-[#172B4D]">{data.awb}</h1>
            <StatusBadge status={data.deliveryStatus} />
            <SourceBadge source={data.source} />
            <Badge>{data.brand.brandName}</Badge>
          </div>
          <p className="text-xs text-[#475569]">
            Order {data.orderId} | {humanizeReason(data.ndrReason)} | Attempt #{data.attemptCount}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeConv ? (
            <Link href={`/chat/${activeConv.id}`}>
              <Button variant="secondary" size="sm">
                <ExternalLink className="h-3.5 w-3.5" />
                Open Customer Chat
              </Button>
            </Link>
          ) : (
            <Button size="sm" onClick={startChat} disabled={busy}>
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Initiate Recovery Chat
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-md border border-[#15803D]/30 bg-green-50 px-3.5 py-2 text-xs text-[#15803D]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Card>
          <CardHeader>
            <CardTitle>Shipment and Contact</CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-[#475569]">Customer</span>
              <span className="font-medium text-[#172B4D]">{data.customerName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Masked Phone</span>
              <span className="font-mono text-[#172B4D]">{data.maskedPhone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#475569]">Payment</span>
              <span className="font-medium text-[#172B4D]">
                {data.paymentMode} ({formatCurrencyInr(data.codAmount)})
              </span>
            </div>
            <div className="pt-2 border-t border-[#E2E8F0]">
              <div className="text-[#475569] mb-0.5">Address</div>
              <div className="text-[#172B4D]">
                {data.deliveryAddress}
                {data.landmark ? `, Near ${data.landmark}` : ""}
              </div>
              <div className="text-[#475569]">
                {data.city}, {data.pincode}
              </div>
            </div>
            {data.courierRemark && (
              <div className="pt-2 border-t border-[#E2E8F0]">
                <div className="text-[#475569] mb-0.5">Courier Remark</div>
                <div className="text-[#172B4D]">{data.courierRemark}</div>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Structured Outcome</CardTitle>
            <CardDescription>Validated extraction from conversation</CardDescription>
          </CardHeader>
          <CardContent className="text-xs space-y-2">
            {!latestOutcome ? (
              <div className="text-[#475569]">No structured outcome captured yet.</div>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Outcome Type</span>
                  <StatusBadge status={latestOutcome.outcomeType} />
                </div>
                <div className="flex justify-between">
                  <span className="text-[#475569]">Confirmation</span>
                  <StatusBadge status={latestOutcome.confirmationStatus} />
                </div>
                {latestOutcome.newDeliveryDate && (
                  <div className="flex justify-between">
                    <span className="text-[#475569]">Scheduled Slot</span>
                    <span className="font-medium text-[#172B4D]">
                      {latestOutcome.newDeliveryDate} ({latestOutcome.newDeliverySlot})
                    </span>
                  </div>
                )}
                {latestOutcome.correctedAddress && (
                  <div>
                    <span className="text-[#475569] block">Corrected Address</span>
                    <span className="text-[#172B4D]">
                      {latestOutcome.correctedAddress}
                      {latestOutcome.landmark ? `, Landmark: ${latestOutcome.landmark}` : ""},{" "}
                      {latestOutcome.correctedPincode}
                    </span>
                    <div className="text-[11px] text-[#475569]">
                      Pincode serviceable:{" "}
                      {latestOutcome.pincodeServiceable === true
                        ? "Verified"
                        : latestOutcome.pincodeServiceable === false
                          ? "Not serviceable"
                          : "Unverified"}
                    </div>
                  </div>
                )}
                {latestOutcome.paymentLink && (
                  <div>
                    <span className="text-[#475569] block">Prepaid Payment Link</span>
                    <span className="font-mono text-[11px] text-[#2563EB] break-all">
                      {latestOutcome.paymentLink}
                    </span>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>TMS Write-Back Journal</CardTitle>
            <CardDescription>Idempotency key ledger and reconciliation</CardDescription>
          </CardHeader>
          <CardContent className="text-xs space-y-2.5">
            {data.recoveryActions.length === 0 ? (
              <div className="text-[#475569]">No TMS writes attempted yet.</div>
            ) : (
              data.recoveryActions.map((act) => (
                <div
                  key={act.id}
                  className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[#172B4D] uppercase text-[11px]">
                      {act.actionType}
                    </span>
                    <StatusBadge status={act.status} />
                  </div>
                  <div className="font-mono text-[10px] text-[#475569] truncate">
                    {act.idempotencyKey}
                  </div>
                  <div className="text-[10px] text-[#475569]">
                    Attempts: {act.attempts}
                    {act.reconciledAt ? " | Reconciled" : ""}
                  </div>
                  {act.errorMessage && (
                    <div className="text-[10px] text-[#DC2626]">{act.errorMessage}</div>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <div>
                <CardTitle>Conversation and Human Takeover</CardTitle>
                <CardDescription>
                  {activeConv
                    ? `Step: ${activeConv.currentStep} | Intent: ${activeConv.currentIntent || "None"}`
                    : "Start a chat to view transcript"}
                </CardDescription>
              </div>
              {activeConv && (
                <div className="flex items-center gap-1.5">
                  <LanguageBadge lang={activeConv.detectedLanguage} />
                  <StatusBadge status={activeConv.status} />
                </div>
              )}
            </CardHeader>
            <CardContent className="space-y-4">
              {activeConv && (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-[#F8FAFC] border border-[#E2E8F0] p-2.5">
                  {activeConv.optedOut && (
                    <div className="flex items-center gap-1 text-xs font-medium text-[#172B4D] mr-auto">
                      <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626]" />
                      Opted out (STOP): outbound messaging blocked
                    </div>
                  )}
                  {!activeConv.humanTakeover ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => handleTakeoverAction("takeover")}
                    >
                      <Hand className="h-3.5 w-3.5" />
                      Take Over (Pause Automation)
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="success"
                      disabled={busy}
                      onClick={() => handleTakeoverAction("resume")}
                    >
                      <Play className="h-3.5 w-3.5" />
                      Resume Automation
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => handleTakeoverAction("manual_resolve")}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Manually Resolved
                  </Button>
                </div>
              )}

              <div className="max-h-96 overflow-y-auto space-y-2.5 pr-1">
                {!activeConv || activeConv.messages.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[#475569]">
                    No messages recorded yet.
                  </div>
                ) : (
                  activeConv.messages.map((m) => {
                    const isInternal = m.metadata?.internal === true;
                    const isCustomer = m.sender === "customer";
                    const isAgent = m.sender === "agent";
                    return (
                      <div
                        key={m.id}
                        className={`rounded-md px-3 py-2 text-xs border ${
                          isInternal
                            ? "bg-amber-50 border-amber-200 text-amber-900"
                            : isCustomer
                              ? "bg-[#F1F5F9] border-[#E2E8F0] text-[#172B4D] mr-10"
                              : isAgent
                                ? "bg-[#EFF6FF] border-[#2563EB]/25 text-[#172B4D] ml-10"
                                : "bg-green-50 border-[#15803D]/25 text-[#172B4D] ml-10"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1 text-[10px] font-medium text-[#475569] uppercase">
                          <span>
                            {isInternal ? "Internal Note" : isAgent ? "Ops Agent" : m.sender}
                            {m.intent ? ` | ${m.intent}` : ""}
                          </span>
                          <span>
                            {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="whitespace-pre-wrap leading-relaxed">{m.messageText}</div>
                      </div>
                    );
                  })
                )}
              </div>

              {activeConv && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#E2E8F0]">
                  <div className="space-y-2">
                    <label className="text-[11px] font-medium text-[#172B4D] flex items-center gap-1">
                      <Send className="h-3 w-3" /> Manual Customer Reply
                    </label>
                    <Textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      placeholder={
                        activeConv.optedOut
                          ? "Blocked: customer opted out"
                          : "Write a manual reply..."
                      }
                      disabled={activeConv.optedOut || busy}
                      className="text-xs min-h-[68px]"
                    />
                    <Button
                      size="sm"
                      disabled={activeConv.optedOut || !replyText.trim() || busy}
                      onClick={() => sendOperatorMessage(false)}
                    >
                      Send Manual Reply
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[11px] font-medium text-[#172B4D] flex items-center gap-1">
                      <StickyNote className="h-3 w-3" /> Internal Ops Note
                    </label>
                    <Textarea
                      value={noteText}
                      onChange={(e) => setNoteText(e.target.value)}
                      placeholder="Hidden from customer chat..."
                      disabled={busy}
                      className="text-xs min-h-[68px]"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!noteText.trim() || busy}
                      onClick={() => sendOperatorMessage(true)}
                    >
                      Save Internal Note
                    </Button>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle>Shipment Event Timeline</CardTitle>
            <CardDescription>Chronological audit log persisted in database</CardDescription>
          </CardHeader>
          <CardContent>
            {data.events.length === 0 ? (
              <div className="text-xs text-[#475569]">No events recorded.</div>
            ) : (
              <ol className="relative border-l border-[#E2E8F0] ml-2 space-y-4">
                {data.events.map((evt) => (
                  <li key={evt.id} className="ml-4">
                    <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#2563EB]" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-[#172B4D]">
                        {evt.eventType.replace(/_/g, " ")}
                      </span>
                      <span className="text-[10px] text-[#475569] tabular-nums whitespace-nowrap">
                        {new Date(evt.createdAt).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-[#475569] mt-0.5 leading-snug">{evt.description}</p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
