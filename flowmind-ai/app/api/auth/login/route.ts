import { NextResponse } from "next/server";
import { normalizeEmail, verifyPassword } from "@/lib/auth/password";
import { createSession, pruneExpiredSessions } from "@/lib/auth/session";
import { ensureMembership, findUserByEmail } from "@/lib/auth/users";
import { isDbConfigured } from "@/lib/db/config";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import { firstIssue, loginSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

function safeNext(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

/** Sign in with email + password. Errors stay deliberately generic. */
export async function POST(request: Request) {
  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: "demo_mode", message: "No database is configured. Set MYSQL_DATABASE in .env.local to enable accounts." },
      { status: 503 },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_login", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const email = normalizeEmail(parsed.data.email);
  if (rateLimited(`login:${email}`, 10, 600) || rateLimited(`login-ip:${callerIp(request)}`, 50, 600)) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many sign-in attempts. Try again in 10 minutes." },
      { status: 429 },
    );
  }

  const user = await findUserByEmail(email);

  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json(
      { error: "invalid_credentials", message: "That email and password do not match an account." },
      { status: 401 },
    );
  }

  // Defensive: accounts created before provisioning ran still get a workspace.
  await ensureMembership(user);
  await createSession(user.id, {
    userAgent: request.headers.get("user-agent") ?? undefined,
    ip: request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
  });
  await pruneExpiredSessions();

  return NextResponse.json({ ok: true, redirect: safeNext(parsed.data.next) });
}
