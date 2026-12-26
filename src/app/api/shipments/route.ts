import { NextRequest, NextResponse } from "next/server";
import { getRepository } from "@/lib/database";
import type { ShipmentFilter } from "@/lib/database/repository";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const filterVal = (sp.get("filter") || "all") as ShipmentFilter["filter"];
    const sourceVal = (sp.get("source") || "all") as ShipmentFilter["source"];
    const repo = getRepository();
    const result = await repo.listShipments({
      search: sp.get("search") || undefined,
      filter: filterVal,
      source: sourceVal,
      brandId: sp.get("brandId") || undefined,
      reason: sp.get("reason") || undefined,
      page: Number(sp.get("page") || "1"),
      pageSize: Number(sp.get("pageSize") || "20"),
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load shipments" },
      { status: 500 }
    );
  }
}
