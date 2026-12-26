import { NextResponse } from "next/server";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const repo = getRepository();
    const runs = await repo.listEvaluationRuns(10);
    return NextResponse.json({ items: runs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load evaluation runs" },
      { status: 500 }
    );
  }
}
