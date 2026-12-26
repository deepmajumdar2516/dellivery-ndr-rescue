import { NextRequest, NextResponse } from "next/server";
import { isCronOrOperatorAuthorized } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { processDueReminders } from "@/services/reminders/processor";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(req: NextRequest) {
  if (!isCronOrOperatorAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const repo = getRepository();
    const result = await processDueReminders(repo);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process reminders" },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}

export async function POST(req: NextRequest) {
  return handle(req);
}
