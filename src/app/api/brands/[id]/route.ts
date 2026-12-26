import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/database";
import { brandUpdateSchema } from "@/lib/validation/schemas";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = brandUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid brand settings", details: parsed.error.flatten() },
        { status: 400 }
      );
    }
    const repo = getRepository();
    const existing = await repo.getBrandById(id);
    if (!existing) {
      return NextResponse.json({ error: "Brand not found" }, { status: 404 });
    }
    const updated = await repo.updateBrand(id, parsed.data);
    return NextResponse.json({ brand: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update brand" },
      { status: 500 }
    );
  }
}
