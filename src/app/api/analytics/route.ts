import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/database";
import { computeAnalytics, type AnalyticsScope } from "@/services/analytics/metrics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const rawScope = req.nextUrl.searchParams.get("scope") || "operational";
    const scope: AnalyticsScope = ["operational", "live_tms", "pilot_import", "all"].includes(
      rawScope
    )
      ? (rawScope as AnalyticsScope)
      : "operational";
    const repo = getRepository();
    const summary = await computeAnalytics(repo, scope);
    return NextResponse.json(summary);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to compute analytics" },
      { status: 500 }
    );
  }
}
