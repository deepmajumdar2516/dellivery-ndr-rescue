import { NextRequest, NextResponse } from "next/server";
import { toPublicConversation } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { chatMessageSchema } from "@/lib/validation/schemas";
import { processCustomerMessage } from "@/services/conversation/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = chatMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Message text is required", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const existing = await repo.getConversationById(id);
    if (!existing) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    const result = await processCustomerMessage(repo, id, parsed.data.text);
    const messages = await repo.getMessages(id, false);
    return NextResponse.json({
      conversation: toPublicConversation(result.conversation),
      replies: result.messages,
      messages,
      executedAction: result.executedAction ?? null,
      tmsWriteStatus: result.tmsWriteStatus ?? null,
      skippedReason: result.skippedReason ?? null,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send message" },
      { status: 500 }
    );
  }
}
