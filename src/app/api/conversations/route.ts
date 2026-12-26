import { NextRequest, NextResponse } from "next/server";
import { toPublicConversation } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const repo = getRepository();
    const list = await repo.listConversations({
      status: sp.get("status") || "all",
      search: sp.get("search") || undefined,
      humanTakeover:
        sp.get("humanTakeover") === "true"
          ? true
          : sp.get("humanTakeover") === "false"
            ? false
            : undefined,
      limit: Number(sp.get("limit") || "100"),
    });
    return NextResponse.json({ items: list.map(toPublicConversation) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load conversations" },
      { status: 500 }
    );
  }
}
