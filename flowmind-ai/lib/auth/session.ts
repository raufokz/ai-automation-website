import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { RowDataPacket } from "mysql2";
import { SESSION_COOKIE } from "@/lib/auth/cookie";
import { APP_URL } from "@/lib/db/config";
import { requirePool } from "@/lib/db/pool";
import type { SessionUser } from "@/lib/types";

/**
 * Cookie-backed sessions stored in MySQL.
 *
 * The browser receives a random 32-byte token; the database only ever stores
 * its SHA-256 hash. Session lookups are a single indexed join, and expiry is
 * enforced in SQL (`expires_at > UTC_TIMESTAMP()`).
 */

export { SESSION_COOKIE };
const SESSION_TTL_DAYS = 30;

function cookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: APP_URL.startsWith("https://"),
    path: "/",
    maxAge,
  };
}

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function sqlDateTime(date: Date) {
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

interface SessionUserRow extends RowDataPacket {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
}

/** Create a session row and set the HttpOnly cookie. */
export async function createSession(userId: string, meta: { userAgent?: string; ip?: string } = {}) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86_400_000);

  await requirePool().query(
    `INSERT INTO sessions (id, user_id, token_hash, user_agent, ip, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      userId,
      hashToken(token),
      meta.userAgent?.slice(0, 500) ?? null,
      meta.ip?.slice(0, 60) ?? null,
      sqlDateTime(expiresAt),
    ],
  );

  (await cookies()).set(SESSION_COOKIE, token, cookieOptions(SESSION_TTL_DAYS * 86_400));
  return { token, expiresAt };
}

/** Resolve the signed-in user from the session cookie, or null. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const [rows] = await requirePool().query<SessionUserRow[]>(
    `SELECT u.id, u.email, u.name, u.avatar_url
       FROM sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ?
        AND s.expires_at > UTC_TIMESTAMP()
      LIMIT 1`,
    [hashToken(token)],
  );

  const row = rows[0];
  if (!row) return null;

  return {
    id: row.id,
    email: row.email,
    name: row.name || row.email.split("@")[0],
    avatarUrl: row.avatar_url,
  };
}

/** Delete the current session row (if any) and clear the cookie. */
export async function destroyCurrentSession() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (token) {
    await requirePool().query("DELETE FROM sessions WHERE token_hash = ?", [hashToken(token)]);
  }
  (await cookies()).set(SESSION_COOKIE, "", { ...cookieOptions(0), maxAge: 0 });
}

/** Remove expired sessions; called opportunistically by the auth routes. */
export async function pruneExpiredSessions() {
  try {
    await requirePool().query("DELETE FROM sessions WHERE expires_at <= UTC_TIMESTAMP()");
  } catch {
    // Housekeeping must never block a sign-in.
  }
}
