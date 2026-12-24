import { NextResponse } from "next/server";
import { z } from "zod";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, getSessionUser } from "@/lib/auth/session";
import { findUserById } from "@/lib/auth/users";
import { isDbConfigured } from "@/lib/db/config";
import { requirePool } from "@/lib/db/pool";
import { rateLimited } from "@/lib/rate-limit";
import { firstIssue } from "@/lib/schemas";

export const dynamic = "force-dynamic";

const passwordSchema = z.object({
  currentPassword: z.string().max(200).optional().default(""),
  newPassword: z.string().min(8, "Use at least 8 characters").max(200),
});

/** Change (or first set) the signed-in user's password. */
export async function POST(request: Request) {
  if (!isDbConfigured()) {
    return NextResponse.json({ error: "demo_mode", message: "Passwords need a connected database." }, { status: 503 });
  }

  const session = await getSessionUser();
  if (!session) {
    return NextResponse.json({ error: "unauthorized", message: "Sign in again." }, { status: 401 });
  }

  const parsed = passwordSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_password", message: firstIssue(parsed.error) }, { status: 400 });
  }

  if (rateLimited(`password:${session.id}`, 8, 600)) {
    return NextResponse.json({ error: "rate_limited", message: "Too many attempts. Try again later." }, { status: 429 });
  }

  const user = await findUserById(session.id);
  if (!user) {
    return NextResponse.json({ error: "unauthorized", message: "Sign in again." }, { status: 401 });
  }
  // Accounts created through Google or an email link have no password yet.
  if (user.password_hash && !verifyPassword(parsed.data.currentPassword, user.password_hash)) {
    return NextResponse.json({ error: "wrong_password", message: "Your current password is not correct." }, { status: 403 });
  }

  const pool = requirePool();
  await pool.query("UPDATE users SET password_hash = ? WHERE id = ?", [hashPassword(parsed.data.newPassword), user.id]);
  // Sign every other device out, then give this browser a fresh session.
  await pool.query("DELETE FROM sessions WHERE user_id = ?", [user.id]);
  await createSession(user.id, { userAgent: request.headers.get("user-agent") ?? undefined });

  return NextResponse.json({ ok: true });
}
