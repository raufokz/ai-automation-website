import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { requestOrigin } from "@/lib/request-origin";

/**
 * Auth middleware (Edge runtime).
 *
 * We cannot talk to MySQL from the Edge, so this only performs a cheap gate:
 * it checks that a session cookie exists. Every page and API route still
 * validates the session properly on the server (Node runtime) — a forged cookie
 * simply fails there and redirects to /login.
 *
 * In demo mode (no MYSQL_DATABASE) the dashboard stays open so the product can
 * be explored without configuring a database.
 */

export function middleware(request: NextRequest) {
  const connected = Boolean(process.env.MYSQL_DATABASE || process.env.DATABASE_URL);
  if (!connected) return NextResponse.next();

  const hasSession = Boolean(request.cookies.get(SESSION_COOKIE)?.value);
  const { pathname, search } = request.nextUrl;

  // Signed-in users are bounced away from /login in the auth layout instead: only
  // the server can tell a live session from an expired cookie, and redirecting
  // on the cookie alone would loop between /login and /dashboard.
  if (!hasSession && pathname.startsWith("/dashboard")) {
    const redirectUrl = new URL("/login", requestOrigin(request));
    redirectUrl.searchParams.set("next", `${pathname}${search}`);
    return NextResponse.redirect(redirectUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Run on everything except static assets and image optimisation files.
     */
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
