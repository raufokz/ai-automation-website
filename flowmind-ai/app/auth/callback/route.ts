import { NextResponse, type NextRequest } from "next/server";
import { requestOrigin } from "@/lib/request-origin";

/**
 * Legacy compatibility callback.
 *
 * Older emails and bookmarks point at `/auth/callback` (the old Supabase OAuth
 * exchange). AI Automation's self-hosted auth now completes at `/auth/confirm`
 * (magic links) and `/api/auth/google/callback` (Google), so this route simply
 * forwards visitors to the dashboard — the middleware sends guests to /login.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const origin = requestOrigin(request);
  const next = searchParams.get("next") ?? "/dashboard";
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  return NextResponse.redirect(`${origin}${safeNext}`);
}
