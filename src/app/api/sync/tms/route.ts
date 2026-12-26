import { NextRequest, NextResponse } from "next/server";
import { isCronOrOperatorAuthorized } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { createDefaultTmsClient } from "@/services/tms/client";
import { ingestNdrEventsBatch } from "@/services/tms/ingestion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(req: NextRequest) {
  if (!isCronOrOperatorAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const client = createDefaultTmsClient();
  if (!client) {
    return NextResponse.json(
      { error: "TMS_API_KEY is not configured. Configure it to enable live TMS polling." },
      { status: 400 }
    );
  }

  const repo = getRepository();
  const maxPages = Math.min(10, Math.max(1, Number(req.nextUrl.searchParams.get("pages") || "1")));
  const pageParam = req.nextUrl.searchParams.get("page");
  const resetCursor = req.nextUrl.searchParams.get("reset") === "true";

  try {
    await repo.updateSyncState({ status: "running", errorMessage: null });
    const state = await repo.getSyncState();
    const startPage = pageParam
      ? Math.max(1, Number(pageParam))
      : resetCursor
        ? 1
        : state.lastPage > 0
          ? state.lastPage + 1
          : 1;

    const batch = await client.getAllNdrEvents({
      status: "open",
      perPage: 50,
      startPage,
      maxPages,
    });

    const { created, skippedOrUpdated } = await ingestNdrEventsBatch(repo, batch.events, "tms_sync");

    const updatedState = await repo.updateSyncState({
      lastPage: pageParam ? state.lastPage : batch.hasMore ? batch.lastPage : 0,
      totalSynced: state.totalSynced + created,
      lastSyncedAt: new Date(),
      status: "idle",
      errorMessage: null,
    });

    return NextResponse.json({
      fetched: batch.events.length,
      created,
      skippedOrUpdated,
      page: startPage,
      hasMore: batch.hasMore,
      syncState: updatedState,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "TMS sync failed";
    await repo.updateSyncState({ status: "error", errorMessage: message }).catch(() => {});
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
