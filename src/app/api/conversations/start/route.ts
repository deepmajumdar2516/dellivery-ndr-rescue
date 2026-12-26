import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toPublicConversation } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { startConversation } from "@/services/conversation/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const startSchema = z.object({
  shipmentId: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = startSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "shipmentId is required" }, { status: 400 });
    }
    const repo = getRepository();
    const shipment = await repo.getShipmentById(parsed.data.shipmentId);
    if (!shipment) {
      return NextResponse.json({ error: "Shipment not found" }, { status: 404 });
    }
    // Reuse latest active conversation if one already exists unless opted out/closed.
    const existing = shipment.conversations[0];
    if (existing && ["pending", "active", "awaiting_confirmation"].includes(existing.status)) {
      return NextResponse.json({
        conversation: toPublicConversation(existing),
        reused: true,
      });
    }
    const { conversation, initialMessage } = await startConversation(repo, shipment);
    return NextResponse.json({
      conversation: toPublicConversation(conversation),
      initialMessage,
      reused: false,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to start conversation" },
      { status: 500 }
    );
  }
}
