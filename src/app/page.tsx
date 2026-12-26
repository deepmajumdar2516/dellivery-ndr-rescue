"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Languages,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { SiteFooter } from "@/components/layout/site-footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, Input } from "@/components/ui/card";

export default function HomePage() {
  const router = useRouter();
  const [passcodeRequired, setPasscodeRequired] = useState(false);
  const [passcode, setPasscode] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<{
    database?: string;
    aiProvider?: string;
    tmsConfigured?: boolean;
    evalApiEnabled?: boolean;
  } | null>(null);

  useEffect(() => {
    fetch("/api/auth/session")
      .then((r) => r.json())
      .then((d) => setPasscodeRequired(Boolean(d.required)))
      .catch(() => {});
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setHealth(d))
      .catch(() => {});
  }, []);

  async function handleEnter(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        setError(d.error || "Access denied");
        return;
      }
      router.push("/dashboard");
    } catch {
      setError("Network error while verifying session.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col text-[#172B4D]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="h-7 w-7 rounded bg-[#172B4D] text-white flex items-center justify-center font-semibold text-xs">
              D
            </span>
            <span className="font-semibold text-[#172B4D] text-sm tracking-tight">
              Dellivery NDR Rescue
            </span>
          </Link>
          <div className="flex items-center gap-5 text-xs text-[#475569]">
            <Link href="/dashboard/evaluations" className="hover:text-[#2563EB] transition-colors">
              Evaluation Harness
            </Link>
            <Link href="/dashboard" className="font-medium text-[#2563EB] hover:text-[#1D4ED8] transition-colors">
              Operations Console
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-14 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <div className="inline-flex items-center rounded border border-[#2563EB]/25 bg-[#EFF6FF] px-2.5 py-1 text-xs font-medium text-[#1D4ED8]">
            COD Failed Delivery Recovery Platform
          </div>
          <h1 className="text-3xl sm:text-4xl font-semibold text-[#172B4D] tracking-tight leading-tight">
            Recover failed deliveries before they become returns.
          </h1>
          <p className="text-sm sm:text-base text-[#475569] leading-relaxed max-w-xl">
            Resolve Cash on Delivery exceptions through structured chat in English, Hindi,
            Hinglish, and Tamil. Every shipment update requires explicit customer confirmation,
            validates pincode serviceability, masks personal identifiers, and writes back to the
            TMS idempotently.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
              <Languages className="h-4 w-4 text-[#2563EB] mb-2" />
              <div className="text-xs font-semibold text-[#172B4D]">Four Languages</div>
              <div className="text-[11px] text-[#475569] mt-0.5">
                English, Hindi, Hinglish, and Tamil native scripts
              </div>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
              <ShieldCheck className="h-4 w-4 text-[#15803D] mb-2" />
              <div className="text-xs font-semibold text-[#172B4D]">Safe TMS Write-Back</div>
              <div className="text-[11px] text-[#475569] mt-0.5">
                Idempotency keys with read-back reconciliation
              </div>
            </div>
            <div className="rounded-md border border-[#E2E8F0] bg-white p-4">
              <BarChart3 className="h-4 w-4 text-[#172B4D] mb-2" />
              <div className="text-xs font-semibold text-[#172B4D]">Operator Control</div>
              <div className="text-[11px] text-[#475569] mt-0.5">
                Human takeover, manual replies, and audit timeline
              </div>
            </div>
          </div>

          {health && (
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#475569] pt-1">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2
                  className={`h-3.5 w-3.5 ${
                    health.database === "connected" || health.database === "memory_store"
                      ? "text-[#15803D]"
                      : "text-[#D97706]"
                  }`}
                />
                Database: {health.database}
              </span>
              <span>NLU Mode: {health.aiProvider}</span>
              <span>TMS Key: {health.tmsConfigured ? "Configured" : "Per-request or unset"}</span>
              <span>Eval API: {health.evalApiEnabled ? "Enabled" : "Disabled"}</span>
            </div>
          )}
        </div>

        <div className="lg:col-span-5">
          <Card className="border-[#E2E8F0]">
            <CardContent className="p-6 space-y-5">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#172B4D]">
                  <Lock className="h-4 w-4 text-[#2563EB]" />
                  Operations Console Access
                </div>
                <p className="text-xs text-[#475569]">
                  {passcodeRequired
                    ? "Enter your workspace access passcode to open the operations desk."
                    : "Access passcode is not configured. Open the operations workspace directly."}
                </p>
              </div>

              <form onSubmit={handleEnter} className="space-y-3">
                {passcodeRequired && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-[#172B4D]" htmlFor="passcode">
                      Access Passcode
                    </label>
                    <Input
                      id="passcode"
                      type="password"
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="Enter passcode"
                      required
                    />
                  </div>
                )}

                {error && (
                  <div className="rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-[#DC2626]">
                    {error}
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={loading}>
                  {loading ? "Opening..." : "Open Operations Dashboard"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              <div className="border-t border-[#E2E8F0] pt-4 text-[11px] text-[#475569] space-y-1.5">
                <div className="font-medium text-[#172B4D]">Automated Evaluation Endpoints</div>
                <div className="font-mono text-[10px] bg-[#F8FAFC] border border-[#E2E8F0] rounded px-2 py-1 text-[#172B4D]">
                  POST /api/eval/conversations
                </div>
                <div className="font-mono text-[10px] bg-[#F8FAFC] border border-[#E2E8F0] rounded px-2 py-1 text-[#172B4D]">
                  POST /api/eval/conversations/&#123;id&#125;/messages
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
