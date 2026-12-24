import { NextResponse, type NextRequest } from "next/server";
import { exchangeGoogleCode, fetchGoogleProfile, googleConfigured } from "@/lib/auth/google";
import { createSession, pruneExpiredSessions } from "@/lib/auth/session";
import { ensureMembership, findUserByEmail, findUserByGoogleId, linkGoogleAccount, upsertUser } from "@/lib/auth/users";
import { isDbConfigured } from "@/lib/db/config";
import { requestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

function decodeNext(state: string | null) {
  if (!state) return "/dashboard";
  const [, encoded] = state.split(".");
  if (!encoded) return "/dashboard";
  try {
    const next = Buffer.from(encoded, "base64url").toString("utf8");
    return next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard";
  } catch {
    return "/dashboard";
  }
}

/**
 * Google OAuth callback.
 *
 * Verifies the CSRF state cookie, exchanges the code for a profile, then
 * creates (or links) a AI Automation account and starts a session. Any failure sends
 * the user back to /login with a readable message.
 */
export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);
  const fail = (message: string) =>
    NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);

  if (!isDbConfigured() || !googleConfigured()) {
    return fail("Google sign-in is not configured yet.");
  }

  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const returnedState = searchParams.get("state");
  const cookieState = request.cookies.get("ai-automation_oauth_state")?.value;

  if (searchParams.get("error")) {
    return fail("Google sign-in was cancelled.");
  }
  if (!code || !returnedState || !cookieState || !returnedState.startsWith(`${cookieState}.`)) {
    return fail("The Google sign-in request could not be verified. Please try again.");
  }

  const safeNext = decodeNext(returnedState);

  try {
    const { access_token: accessToken } = await exchangeGoogleCode(code, origin);
    if (!accessToken) return fail("Google did not return an access token.");

    const profile = await fetchGoogleProfile(accessToken);

    // Prefer an existing Google identity, then an email match, else create one.
    let user = await findUserByGoogleId(profile.sub);
    if (!user) {
      const byEmail = await findUserByEmail(profile.email);
      if (byEmail) {
        user = byEmail;
        if (!user.google_id) await linkGoogleAccount(user.id, profile.sub, profile.picture);
      } else {
        const created = await upsertUser({
          email: profile.email,
          name: profile.name,
          googleId: profile.sub,
          avatarUrl: profile.picture ?? null,
        });
        user = created.user;
      }
    }

    await ensureMembership(user);
    await createSession(user.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    });
    await pruneExpiredSessions();

    const response = NextResponse.redirect(`${origin}${safeNext}`);
    response.cookies.set("ai-automation_oauth_state", "", { path: "/", maxAge: 0 });
    return response;
  } catch (error) {
    return fail(
      error instanceof Error ? `Google sign-in failed: ${error.message}` : "Google sign-in failed.",
    );
  }
}
