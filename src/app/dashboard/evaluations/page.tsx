"use client";

import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Play } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrencyInr } from "@/lib/utils/cn";

interface EvalFailure {
  conversationId: string;
  expectedLanguage: string;
  predictedLanguage: string;
  expectedAction: string;
  predictedAction: string;
  failureReason: string | null;
  turns: string[];
}

interface EvalRun {
  id: string;
  mode: string;
  totalCases: number;
  passedCases: number;
  failedCases: number;
  outcomeAccuracy: number;
  languageAccuracy: number;
  estimatedCostInr: number;
  createdAt: string;
  results: {
    costNote?: string;
    referenceDateIst?: string;
    estimatedCostPerRescuedInr?: number;
    failedDetails?: EvalFailure[];
  };
}

export default function EvaluationsPage() {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [active, setActive] = useState<EvalRun | null>(null);
  const [mode, setMode] = useState<"deterministic" | "auto" | "gemini">("deterministic");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/evaluations")
      .then((r) => r.json())
      .then((d) => {
        const list = (d.items || []) as EvalRun[];
        setRuns(list);
        if (list.length > 0) setActive(list[0]);
      })
      .catch(() => {});
  }, []);

  async function handleRun() {
    setRunning(true);
    setError(null);
    try {
      const res = await fetch("/api/evaluations/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Evaluation run failed");
      const newRun = d.run as EvalRun;
      setRuns((prev) => [newRun, ...prev]);
      setActive(newRun);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[#172B4D] tracking-tight">
            Evaluation Harness (300 Sample Conversations)
          </h1>
          <p className="text-xs text-[#475569] mt-0.5">
            Offline benchmark isolated from operational metrics. Compares English, Hindi, Hinglish,
            and Tamil conversations against pilot gold labels.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Evaluation mode"
            value={mode}
            onChange={(e) => setMode(e.target.value as "deterministic" | "auto" | "gemini")}
            className="h-8 rounded-md border border-[#E2E8F0] bg-white px-2.5 text-xs text-[#172B4D]"
          >
            <option value="deterministic">Deterministic (zero API cost)</option>
            <option value="auto">Hybrid Auto (LLM on low confidence)</option>
            <option value="gemini">Gemini Full LLM</option>
          </select>
          <Button size="sm" onClick={handleRun} disabled={running}>
            <Play className="h-3.5 w-3.5" />
            {running ? "Running 300 cases..." : "Run Evaluation"}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-md border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-[#DC2626]">
          {error}
        </div>
      )}

      {!active ? (
        <Card>
          <CardContent className="py-12 text-center space-y-3">
            <p className="text-sm text-[#475569]">
              No evaluation runs recorded yet. Click <strong>Run Evaluation</strong> to test all
              300 conversations in{" "}
              <code className="font-mono text-xs bg-[#F1F5F9] px-1.5 py-0.5 rounded">
                data/sample_conversations.jsonl
              </code>
              .
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-[#475569]">Outcome Accuracy</div>
                <div className="text-2xl font-semibold text-[#15803D] tabular-nums mt-1">
                  {active.outcomeAccuracy}%
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-[#475569]">Language Accuracy</div>
                <div className="text-2xl font-semibold text-[#2563EB] tabular-nums mt-1">
                  {active.languageAccuracy}%
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-[#475569]">Passed / Failed</div>
                <div className="text-2xl font-semibold text-[#172B4D] tabular-nums mt-1">
                  {active.passedCases} /{" "}
                  <span className={active.failedCases > 0 ? "text-[#DC2626]" : "text-[#475569]"}>
                    {active.failedCases}
                  </span>
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-4">
                <div className="text-xs text-[#475569]">Est. Cost / Rescue</div>
                <div className="text-2xl font-semibold text-[#172B4D] tabular-nums mt-1">
                  {formatCurrencyInr(active.results?.estimatedCostPerRescuedInr ?? 0)}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-md border border-[#E2E8F0] bg-white px-4 py-2.5 text-[11px] text-[#475569]">
            <strong className="text-[#172B4D]">Mode:</strong> {active.mode} |{" "}
            <strong className="text-[#172B4D]">Total Cases:</strong> {active.totalCases} |{" "}
            <strong className="text-[#172B4D]">Reference Date:</strong>{" "}
            {active.results?.referenceDateIst || "2026-12-28"} (IST weekday so gold offsets 1 to 2
            do not collide with Sundays; Sunday rejection is verified in unit tests).{" "}
            {active.results?.costNote}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Failed Cases ({active.results?.failedDetails?.length ?? 0})</CardTitle>
              <CardDescription>
                Cases where predicted outcome or language mismatched the gold label
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!active.results?.failedDetails || active.results.failedDetails.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-[#15803D] py-4">
                  <CheckCircle2 className="h-4 w-4" />
                  All {active.totalCases} sample conversations matched gold outcome and language.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F8FAFC] text-[#475569] border-b border-[#E2E8F0]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Case ID</th>
                        <th className="px-3 py-2 font-medium">Language</th>
                        <th className="px-3 py-2 font-medium">Action</th>
                        <th className="px-3 py-2 font-medium">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {active.results.failedDetails.map((f) => (
                        <tr key={f.conversationId}>
                          <td className="px-3 py-2 font-mono font-medium">{f.conversationId}</td>
                          <td className="px-3 py-2">
                            {f.expectedLanguage} to {f.predictedLanguage}
                          </td>
                          <td className="px-3 py-2">
                            {f.expectedAction} to {f.predictedAction}
                          </td>
                          <td className="px-3 py-2 text-[#DC2626]">
                            <div className="flex items-center gap-1">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              <span>{f.failureReason}</span>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Run History</CardTitle>
            </CardHeader>
            <div className="divide-y divide-[#E2E8F0]">
              {runs.map((r) => (
                <button
                  key={r.id}
                  onClick={() => setActive(r)}
                  className={`w-full text-left px-5 py-3 flex items-center justify-between text-xs hover:bg-[#F8FAFC] cursor-pointer ${
                    active.id === r.id ? "bg-[#EFF6FF]" : ""
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Badge variant="blue">{r.mode}</Badge>
                    <span className="font-medium text-[#172B4D]">
                      Outcome {r.outcomeAccuracy}% | Language {r.languageAccuracy}%
                    </span>
                    <span className="text-[#475569]">
                      ({r.passedCases}/{r.totalCases} passed)
                    </span>
                  </div>
                  <span className="text-[#475569] tabular-nums">
                    {new Date(r.createdAt).toLocaleString("en-IN")}
                  </span>
                </button>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
