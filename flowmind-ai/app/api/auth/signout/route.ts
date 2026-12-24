import { NextResponse, type NextRequest } from "next/server";
import { destroyCurrentSession } from "@/lib/auth/session";
import { isDbConfigured } from "@/lib/db/config";
import { requestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/** Sign out of the current browser session. */
export async function POST() {
  if (isDbConfigured()) await destroyCurrentSession();
  return NextResponse.json({ ok: true });
}

/** Convenience link: /api/auth/signout */
export async function GET(request: NextRequest) {
  if (isDbConfigured()) await destroyCurrentSession();
  return NextResponse.redirect(new URL("/login", requestOrigin(request)));
}
