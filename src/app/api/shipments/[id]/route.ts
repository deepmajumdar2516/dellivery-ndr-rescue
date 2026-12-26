import { NextRequest, NextResponse } from "next/server";
import { toPublicConversation } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const repo = getRepository();
    const detail = await repo.getShipmentById(id);
    if (!detail) {
      return NextResponse.json({ error: "Shipment not found" }, { status: 404 });
    }
    return NextResponse.json({
      ...detail,
      conversations: detail.conversations.map(toPublicConversation),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load shipment" },
      { status: 500 }
    );
  }
}
