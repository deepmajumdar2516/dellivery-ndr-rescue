import { NextResponse } from "next/server";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let dbStatus = "unconfigured";
  if (process.env.DATABASE_URL) {
    try {
      const repo = getRepository();
      await repo.getSyncState();
      dbStatus = "connected";
    } catch {
      dbStatus = "error";
    }
  } else if (process.env.ALLOW_MEMORY_STORE === "true") {
    dbStatus = "memory_store";
  }

  return NextResponse.json({
    ok: dbStatus === "connected" || dbStatus === "memory_store",
    database: dbStatus,
    tmsConfigured: Boolean(process.env.TMS_API_KEY),
    aiProvider: process.env.GEMINI_API_KEY
      ? `gemini (${process.env.GEMINI_MODEL || "gemini-2.5-flash"})`
      : "deterministic_fallback",
    evalApiEnabled: process.env.ENABLE_EVAL_API === "true",
    timestamp: new Date().toISOString(),
  });
}
