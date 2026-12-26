import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COOKIE_NAME = "dellivery_ops_session";

const loginSchema = z.object({
  passcode: z.string().optional().default(""),
});

export async function GET(req: NextRequest) {
  const required = Boolean(process.env.DASHBOARD_ACCESS_CODE);
  const authenticated = !required || req.cookies.get(COOKIE_NAME)?.value === "ok";
  return NextResponse.json({ required, authenticated });
}

export async function POST(req: NextRequest) {
  const expected = process.env.DASHBOARD_ACCESS_CODE;
  const body = await req.json().catch(() => ({}));
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (expected && parsed.data.passcode !== expected) {
    return NextResponse.json({ error: "Invalid access passcode" }, { status: 401 });
  }
  const isHttps =
    req.headers.get("x-forwarded-proto") === "https" ||
    req.nextUrl.protocol === "https:";
  const res = NextResponse.json({ authenticated: true });
  res.cookies.set(COOKIE_NAME, "ok", {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
    maxAge: 60 * 60 * 24,
    path: "/",
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(COOKIE_NAME);
  return res;
}
