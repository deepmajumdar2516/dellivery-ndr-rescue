"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { CheckCheck, Send, ShieldAlert, Truck } from "lucide-react";
import { humanizeStatus } from "@/lib/utils/cn";

interface ChatMessage {
  id: string;
  sender: string;
  messageText: string;
  language: string;
  intent: string | null;
  createdAt: string;
}

interface ConversationState {
  id: string;
  status: string;
  detectedLanguage: string;
  currentStep: string;
  optedOut: boolean;
  humanTakeover: boolean;
  messages: ChatMessage[];
  shipment: {
    awb: string;
    orderId: string;
    brandName: string;
    deliveryStatus: string;
    itemName: string | null;
    codAmount: number;
  };
}

export default function CustomerChatPage() {
  const params = useParams<{ conversationId: string }>();
  const conversationId = params.conversationId;
  const [conv, setConv] = useState<ConversationState | null>(null);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/conversations/${conversationId}`);
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Conversation not found");
      setConv(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load chat");
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [conv?.messages?.length, sending]);

  async function sendMessage(rawText: string) {
    const trimmed = rawText.trim();
    if (!trimmed || !conv || sending || conv.optedOut) return;

    setSending(true);
    setText("");
    setError(null);

    const optimisticId = `tmp-${Date.now()}`;
    setConv((prev) =>
      prev
        ? {
            ...prev,
            messages: [
              ...prev.messages,
              {
                id: optimisticId,
                sender: "customer",
                messageText: trimmed,
                language: prev.detectedLanguage,
                intent: null,
                createdAt: new Date().toISOString(),
              },
            ],
          }
        : prev
    );

    try {
      const res = await fetch(`/api/conversations/${conversationId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Failed to send message");
      setConv((prev) =>
        prev
          ? {
              ...prev,
              status: d.conversation.status,
              detectedLanguage: d.conversation.detectedLanguage,
              currentStep: d.conversation.currentStep,
              optedOut: d.conversation.optedOut,
              humanTakeover: d.conversation.humanTakeover,
              messages: d.messages,
            }
          : prev
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Send failed");
      await load();
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    sendMessage(text);
  }

  const quickReplies = (() => {
    if (!conv || conv.optedOut || conv.humanTakeover) return [];
    if (conv.currentStep === "awaiting_confirmation") {
      return ["Yes, correct", "No, change details", "STOP"];
    }
    if (conv.currentStep === "collecting_slot") {
      return ["Tomorrow morning", "Day after tomorrow evening", "STOP"];
    }
    return ["STOP"];
  })();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EFEAE2] text-sm text-[#475569]">
        Loading your delivery chat...
      </div>
    );
  }

  if (!conv) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#EFEAE2] px-4">
        <div className="rounded-md bg-white border border-[#E2E8F0] p-6 shadow-sm text-center max-w-sm">
          <div className="text-sm font-semibold text-[#172B4D]">Conversation Unavailable</div>
          <p className="text-xs text-[#475569] mt-1">
            {error || "We could not find this chat link."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#E2E8F0] flex items-center justify-center sm:py-6 sm:px-4">
      <div className="w-full sm:max-w-[440px] h-screen sm:h-[780px] sm:max-h-[92vh] flex flex-col bg-white sm:rounded-lg sm:shadow-md overflow-hidden border border-[#CBD5E1]">
        <header className="bg-[#075E54] text-white px-4 py-3 flex items-center gap-3 shrink-0">
          <div className="h-9 w-9 rounded-md bg-white/15 flex items-center justify-center shrink-0">
            <Truck className="h-5 w-5 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm truncate">Dellivery Support</span>
              <span className="inline-block h-2 w-2 rounded-full bg-emerald-300" />
            </div>
            <div className="text-[11px] text-emerald-100 truncate">
              {conv.shipment.brandName} | AWB {conv.shipment.awb}
            </div>
          </div>
          <span className="text-[10px] font-medium bg-white/15 px-2 py-0.5 rounded whitespace-nowrap">
            {humanizeStatus(conv.status)}
          </span>
        </header>

        <div className="bg-[#E8F5E9] border-b border-emerald-200 px-3 py-1.5 text-[11px] text-[#15803D] flex items-center justify-between shrink-0">
          <span>
            Order {conv.shipment.orderId}
            {conv.shipment.itemName ? ` | ${conv.shipment.itemName}` : ""}
          </span>
          <span className="uppercase font-medium text-[10px]">{conv.detectedLanguage}</span>
        </div>

        <main className="flex-1 overflow-y-auto wa-chat-bg px-3 py-4 space-y-2.5">
          {conv.messages.map((m) => {
            const isCustomer = m.sender === "customer";
            const isAgent = m.sender === "agent";
            return (
              <div
                key={m.id}
                className={`flex ${isCustomer ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[82%] rounded-md px-3 py-2 text-[13px] leading-relaxed shadow-[0_1px_1px_rgba(0,0,0,0.08)] ${
                    isCustomer ? "bg-[#DCF8C6] text-[#172B4D]" : "bg-white text-[#172B4D]"
                  }`}
                >
                  {isAgent && (
                    <div className="text-[10px] font-semibold text-[#2563EB] mb-0.5">
                      Operations Agent
                    </div>
                  )}
                  <div className="whitespace-pre-wrap break-words">{m.messageText}</div>
                  <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#475569]">
                    <span>
                      {new Date(m.createdAt).toLocaleTimeString("en-IN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {isCustomer && <CheckCheck className="h-3.5 w-3.5 text-[#2563EB]" />}
                  </div>
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-start">
              <div className="bg-white rounded-md px-3.5 py-2.5 shadow-xs flex items-center gap-1">
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-slate-500" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-slate-500" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-slate-500" />
              </div>
            </div>
          )}

          {conv.humanTakeover && !conv.optedOut && (
            <div className="text-center">
              <span className="inline-block rounded bg-amber-100 text-[#B45309] border border-amber-200 px-3 py-1 text-[11px]">
                A support agent has joined this chat
              </span>
            </div>
          )}

          {conv.optedOut && (
            <div className="flex items-center justify-center gap-1.5 rounded-md bg-white border border-[#E2E8F0] px-3 py-2 text-[11px] text-[#475569]">
              <ShieldAlert className="h-3.5 w-3.5 text-[#DC2626] shrink-0" />
              You have opted out. Automated messages are disabled.
            </div>
          )}

          {error && (
            <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#DC2626]">
              {error}
            </div>
          )}

          <div ref={bottomRef} />
        </main>

        {quickReplies.length > 0 && (
          <div className="bg-[#F0F2F5] border-t border-[#E2E8F0] px-3 pt-2 pb-1 flex gap-1.5 overflow-x-auto shrink-0">
            {quickReplies.map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => sendMessage(q)}
                className={`rounded-md px-3 py-1 text-[11px] font-medium border whitespace-nowrap cursor-pointer ${
                  q === "STOP"
                    ? "bg-white text-[#DC2626] border-red-200 hover:bg-red-50"
                    : "bg-white text-[#075E54] border-emerald-200 hover:bg-emerald-50"
                }`}
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="bg-[#F0F2F5] px-2.5 py-2.5 flex items-center gap-2 shrink-0"
        >
          <input
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              conv.optedOut
                ? "Messaging stopped (opted out)"
                : "Type in English, Hindi, Hinglish, or Tamil..."
            }
            disabled={conv.optedOut || sending}
            className="flex-1 h-10 rounded-md bg-white px-3.5 text-sm text-[#172B4D] placeholder:text-slate-400 border border-[#CBD5E1] focus:outline-none focus:ring-2 focus:ring-[#15803D]/50 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={!text.trim() || sending || conv.optedOut}
            aria-label="Send message"
            className="h-10 w-10 rounded-md bg-[#075E54] text-white flex items-center justify-center hover:bg-[#064E46] disabled:opacity-40 cursor-pointer shrink-0 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
