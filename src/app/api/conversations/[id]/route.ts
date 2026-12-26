import { NextRequest, NextResponse } from "next/server";
import { toPublicConversation } from "@/lib/auth/session";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const includeInternal = req.nextUrl.searchParams.get("internal") === "true";
    const repo = getRepository();
    const conv = await repo.getConversationById(id);
    if (!conv) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }
    const messages = conv.messages.filter((m) =>
      includeInternal ? true : m.metadata?.internal !== true
    );
    return NextResponse.json({
      ...toPublicConversation(conv),
      messages,
      shipment: {
        id: conv.shipment.id,
        awb: conv.shipment.awb,
        orderId: conv.shipment.orderId,
        brandName: conv.shipment.brand.brandName,
        ndrReason: conv.shipment.ndrReason,
        deliveryStatus: conv.shipment.deliveryStatus,
        city: conv.shipment.city,
        pincode: conv.shipment.pincode,
        codAmount: conv.shipment.codAmount,
        paymentMode: conv.shipment.paymentMode,
        paymentLink: conv.shipment.paymentLink,
        itemName: conv.shipment.items?.[0]?.name ?? null,
        maskedPhone: conv.shipment.maskedPhone,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load conversation" },
      { status: 500 }
    );
  }
}
