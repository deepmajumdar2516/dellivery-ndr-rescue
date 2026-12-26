import { NextRequest, NextResponse } from "next/server";
import { toPublicConversation } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { takeoverSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = takeoverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid takeover request", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const conv = await repo.getConversationById(id);
    if (!conv) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const { action, operatorName, note } = parsed.data;
    const now = new Date();
    let updated;

    if (action === "takeover") {
      updated = await repo.updateConversation(id, {
        humanTakeover: true,
        takeoverBy: operatorName,
        status: conv.status === "opted_out" ? "opted_out" : "human_required",
      });
      await repo.addShipmentEvent({
        shipmentId: conv.shipmentId,
        eventType: "HUMAN_TAKEOVER_INITIATED",
        description: `${operatorName} took over the conversation. AI automation paused.`,
        metadata: { operatorName, note: note ?? null, conversationId: id },
      });
    } else if (action === "resume") {
      updated = await repo.updateConversation(id, {
        humanTakeover: false,
        takeoverBy: null,
        status: conv.optedOut ? "opted_out" : "active",
      });
      await repo.addShipmentEvent({
        shipmentId: conv.shipmentId,
        eventType: "AI_AUTOMATION_RESUMED",
        description: `${operatorName} resumed AI automation.`,
        metadata: { operatorName, conversationId: id },
      });
    } else {
      updated = await repo.updateConversation(id, {
        humanTakeover: true,
        takeoverBy: operatorName,
        status: "resolved",
        currentStep: "completed",
        resolvedAt: now,
      });
      await repo.updateShipment(conv.shipmentId, { deliveryStatus: "RESOLVED_MANUAL" });
      await repo.addShipmentEvent({
        shipmentId: conv.shipmentId,
        eventType: "MANUAL_RESOLUTION_MARKED",
        description: `${operatorName} marked shipment as manually resolved.${note ? ` Note: ${note}` : ""}`,
        metadata: { operatorName, conversationId: id },
      });
    }

    return NextResponse.json({ conversation: toPublicConversation(updated) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update takeover state" },
      { status: 500 }
    );
  }
}
