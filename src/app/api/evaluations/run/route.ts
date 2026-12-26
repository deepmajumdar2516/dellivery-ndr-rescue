import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getRepository } from "@/lib/database";
import { runConversationEvaluation } from "@/services/evaluation/harness";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const runSchema = z.object({
  mode: z.enum(["deterministic", "auto", "gemini"]).optional().default("deterministic"),
  limit: z.number().int().min(1).max(300).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const parsed = runSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid evaluation options" }, { status: 400 });
    }
    const summary = await runConversationEvaluation({
      mode: parsed.data.mode,
      limit: parsed.data.limit,
    });
    const repo = getRepository();
    const saved = await repo.createEvaluationRun({
      mode: summary.mode,
      totalCases: summary.totalCases,
      passedCases: summary.passedCases,
      failedCases: summary.failedCases,
      outcomeAccuracy: summary.outcomeAccuracy,
      languageAccuracy: summary.languageAccuracy,
      estimatedCostInr: summary.estimatedTotalCostInr,
      results: {
        costNote: summary.costNote,
        referenceDateIst: summary.referenceDateIst,
        estimatedCostPerRescuedInr: summary.estimatedCostPerRescuedInr,
        failedDetails: summary.failedDetails.slice(0, 100),
      },
    });
    return NextResponse.json({ run: saved, summary });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run evaluation" },
      { status: 500 }
    );
  }
}
