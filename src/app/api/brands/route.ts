import { NextResponse } from "next/server";
import { getRepository } from "@/lib/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const repo = getRepository();
    const brands = await repo.listBrands();
    return NextResponse.json({ items: brands });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load brands" },
      { status: 500 }
    );
  }
}
