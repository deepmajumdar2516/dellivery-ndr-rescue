import { NextRequest, NextResponse } from "next/server";
import { isEvalApiEnabled } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";
import { logger } from "@/lib/utils/logger";
import { evalCreateConversationSchema } from "@/lib/validation/schemas";
import { startConversation } from "@/services/conversation/engine";
import { TmsClient } from "@/services/tms/client";
import { ingestNdrEvent } from "@/services/tms/ingestion";
import { TmsApiError, type TmsNdrEvent } from "@/services/tms/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Mandatory Evaluation Endpoint 1:
 * POST /api/eval/conversations
 * Request:  { "awb": "SHIPMENT_AWB", "tms_api_key": "CUSTOMER_TMS_KEY" }
 * Response: { "conversation_id": "...", "messages": [{ "text": "..." }] }
 */
export async function POST(req: NextRequest) {
  if (!isEvalApiEnabled()) {
    return NextResponse.json(
      { error: "Evaluation API is disabled. Set ENABLE_EVAL_API=true." },
      { status: 403 }
    );
  }

  let json: unknown;
  try {
    json = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = evalCreateConversationSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { awb, tms_api_key } = parsed.data;
  const tms = new TmsClient({ apiKey: tms_api_key });

  try {
    // Always fetch live NDR record from TMS sandbox using the caller's API key.
    let ndrEvent: TmsNdrEvent | null = await tms.getNdrByAwb(awb);

    // If not returned in /v1/ndr listing (e.g. already transitioned), enrich from /v1/shipments/{awb}.
    if (!ndrEvent) {
      const shipmentSnap = await tms.getShipment(awb);
      const failEvent = [...(shipmentSnap.timeline ?? [])]
        .reverse()
        .find((e) => e.event === "DELIVERY_FAILED");
      ndrEvent = {
        ndr_id: `NDR-${awb}`,
        awb: shipmentSnap.awb,
        brand: shipmentSnap.brand,
        reason_code: failEvent?.detail || "OTHER",
        courier_remark: null,
        attempt_no: 1,
        attempted_at: failEvent?.at || new Date().toISOString(),
        payment_mode: shipmentSnap.payment_mode,
        cod_amount: shipmentSnap.cod_amount,
        customer: { name: "Customer", phone: "", preferred_language: null },
        address: shipmentSnap.address,
        status: shipmentSnap.status === "NDR" ? "open" : "closed",
      };
    }

    const repo = getRepository();
    const { shipment } = await ingestNdrEvent(repo, ndrEvent, "eval_api");
    const { conversation, initialMessage } = await startConversation(repo, shipment, {
      tmsApiKey: tms_api_key,
    });

    logger.info("Eval conversation created", {
      conversationId: conversation.id,
      awb,
      reasonCode: shipment.ndrReason,
    });

    return NextResponse.json({
      conversation_id: conversation.id,
      messages: [{ text: initialMessage }],
    });
  } catch (err) {
    if (err instanceof TmsApiError) {
      const status = err.status === 404 ? 404 : err.status === 401 ? 401 : 502;
      return NextResponse.json(
        { error: `TMS lookup failed: ${err.message}` },
        { status }
      );
    }
    logger.error("Eval conversation creation error", {
      awb,
      error: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ error: "Failed to initialize evaluation conversation" }, { status: 500 });
  }
}
