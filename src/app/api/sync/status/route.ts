import { NextResponse } from "next/server";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const repo = getRepository();
    const state = await repo.getSyncState();
    return NextResponse.json({
      syncState: state,
      tmsConfigured: Boolean(process.env.TMS_API_KEY),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load sync status" },
      { status: 500 }
    );
  }
}
