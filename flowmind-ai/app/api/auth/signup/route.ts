import { NextResponse } from "next/server";
import { hashPassword, normalizeEmail } from "@/lib/auth/password";
import { createSession, pruneExpiredSessions } from "@/lib/auth/session";
import { ensureMembership, findUserByEmail, upsertUser } from "@/lib/auth/users";
import { isDbConfigured } from "@/lib/db/config";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import { firstIssue, signupSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

function safeNext(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

/** Create an account with email + password and start a session. */
export async function POST(request: Request) {
  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: "demo_mode", message: "No database is configured. Set MYSQL_DATABASE in .env.local to enable accounts." },
      { status: 503 },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = signupSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_signup", message: firstIssue(parsed.error) }, { status: 400 });
  }

  if (rateLimited(`signup:${callerIp(request)}`, 10, 3600)) {
    return NextResponse.json({ error: "rate_limited", message: "Too many sign-ups. Try again later." }, { status: 429 });
  }

  const email = normalizeEmail(parsed.data.email);
  const existing = await findUserByEmail(email);
  // Any existing row counts, including Google, magic-link and invited accounts:
  // signing up must never hand out a session for an address someone else holds.
  if (existing) {
    return NextResponse.json(
      {
        error: "account_exists",
        message: "An account or invitation already exists for that email. Sign in with Google or an email link.",
      },
      { status: 409 },
    );
  }

  const { user } = await upsertUser({
    email,
    name: parsed.data.name.trim(),
    passwordHash: hashPassword(parsed.data.password),
  });

  await ensureMembership(user);
  await createSession(user.id, {
    userAgent: request.headers.get("user-agent") ?? undefined,
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
  });
  await pruneExpiredSessions();

  return NextResponse.json({ ok: true, redirect: safeNext(parsed.data.next) });
}
