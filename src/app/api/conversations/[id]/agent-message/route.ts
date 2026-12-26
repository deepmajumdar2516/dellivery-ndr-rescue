import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/database";
import { operatorMessageSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = operatorMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid message payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const conv = await repo.getConversationById(id);
    if (!conv) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const { text, internal, operatorName } = parsed.data;
    // Block outbound customer messages when customer opted out (internal notes still allowed!).
    if (!internal && conv.optedOut) {
      return NextResponse.json(
        { error: "Customer has opted out (STOP). Only internal notes are permitted." },
        { status: 409 }
      );
    }

    const now = new Date();
    const msg = await repo.addMessage({
      conversationId: id,
      sender: internal ? "system" : "agent",
      messageText: text,
      language: conv.detectedLanguage,
      intent: internal ? "internal_note" : "manual_reply",
      metadata: { internal, operatorName },
    });

    if (!internal) {
      await repo.updateConversation(id, { lastMessageAt: now });
    }

    await repo.addShipmentEvent({
      shipmentId: conv.shipmentId,
      eventType: internal ? "INTERNAL_NOTE_ADDED" : "MANUAL_AGENT_REPLY",
      description: internal
        ? `${operatorName} added an internal note.`
        : `${operatorName} sent a manual reply to customer.`,
      metadata: { operatorName, internal, conversationId: id },
    });

    return NextResponse.json({ message: msg });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save operator message" },
      { status: 500 }
    );
  }
}
