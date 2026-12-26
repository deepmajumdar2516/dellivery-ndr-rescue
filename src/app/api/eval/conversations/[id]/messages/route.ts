import { NextRequest, NextResponse } from "next/server";
import { isEvalApiEnabled } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { logger } from "@/lib/utils/logger";
import { evalSendMessageSchema } from "@/lib/validation/schemas";
import { processCustomerMessage } from "@/services/conversation/engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mandatory Evaluation Endpoint 2:
 * POST /api/eval/conversations/{id}/messages
 * Request:  { "text": "Customer message" }
 * Response: { "messages": [{ "text": "AI response" }] }
 *
 * Runs strictly synchronously: does NOT return until AI processing,
 * confirmation handling, TMS write-back, and reconciliation complete.
 */
export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!isEvalApiEnabled()) {
    return NextResponse.json(
      { error: "Evaluation API is disabled. Set ENABLE_EVAL_API=true." },
      { status: 403 }
    );
  }

  const { id } = await context.params;

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = evalSendMessageSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const repo = getRepository();
    const existing = await repo.getConversationById(id);
    if (!existing) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const result = await processCustomerMessage(repo, id, parsed.data.text);

    return NextResponse.json({
      messages: result.messages,
    });
  } catch (err) {
    logger.error("Eval message processing error", {
      conversationId: id,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: "Failed to process message" }, { status: 500 });
  }
}
