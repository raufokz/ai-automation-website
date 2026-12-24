import { NextResponse, type NextRequest } from "next/server";
import { googleAuthorizeUrl, googleConfigured, randomOAuthState } from "@/lib/auth/google";
import { isDbConfigured } from "@/lib/db/config";
import { requestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/**
 * Begin the Google OAuth flow.
 *
 * The `state` value is stored in an HttpOnly cookie and echoed back by Google;
 * the callback compares the two to block CSRF. `next` is carried along so the
 * user lands where they intended after consent.
 */
export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);

  if (!isDbConfigured() || !googleConfigured()) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("Google sign-in is not configured yet.")}`,
    );
  }

  const nextParam = request.nextUrl.searchParams.get("next") ?? "/dashboard";
  const safeNext = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/dashboard";
  const state = randomOAuthState();

  const authorizationUrl = new URL(googleAuthorizeUrl(origin, state));
  authorizationUrl.searchParams.set("state", `${state}.${Buffer.from(safeNext).toString("base64url")}`);

  const response = NextResponse.redirect(authorizationUrl.toString());
  response.cookies.set("ai-automation_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https://"),
    path: "/",
    maxAge: 600,
  });
  return response;
}
