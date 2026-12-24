import { NextResponse, type NextRequest } from "next/server";
import { consumeMagicLink } from "@/lib/auth/magic";
import { createSession, pruneExpiredSessions } from "@/lib/auth/session";
import { ensureMembership, upsertUser } from "@/lib/auth/users";
import { isDbConfigured } from "@/lib/db/config";
import { requestOrigin } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

function safeNext(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

/**
 * Magic-link verification.
 *
 * GET /auth/confirm?token=...&next=/dashboard
 *
 * The token is single-use and short-lived. On success the user is created on
 * first sign-in (magic links double as registration), given a workspace, and
 * handed a session cookie.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const origin = requestOrigin(request);
  const token = searchParams.get("token");
  const requestedNext = safeNext(searchParams.get("next"));

  if (!isDbConfigured()) {
    return NextResponse.redirect(`${origin}${requestedNext}`);
  }

  if (!token) {
    return NextResponse.redirect(
      `${origin}/login?error=${encodeURIComponent("This sign-in link is missing its token.")}`,
    );
  }

  const result = await consumeMagicLink(token);
  if (!result.ok) {
    const message =
      result.reason === "expired"
        ? "This sign-in link has expired. Request a new one."
        : result.reason === "used"
          ? "This sign-in link was already used. Request a new one."
          : "This sign-in link is invalid.";
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }

  const nextPath = safeNext(result.nextPath || requestedNext);

  try {
    const { user } = await upsertUser({
      email: result.email,
      name: result.email.split("@")[0],
    });

    await ensureMembership(user);
    await createSession(user.id, {
      userAgent: request.headers.get("user-agent") ?? undefined,
      ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    });
    await pruneExpiredSessions();

    return NextResponse.redirect(`${origin}${nextPath}`);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not complete sign-in.";
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(message)}`);
  }
}
