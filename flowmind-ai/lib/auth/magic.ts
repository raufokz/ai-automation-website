import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { requirePool } from "@/lib/db/pool";

/**
 * One-time magic-link tokens.
 *
 * The raw token travels in the email URL; only its SHA-256 hash is stored. A
 * token can be used once and expires after 15 minutes.
 */

const TTL_MINUTES = 15;

export function hashMagicToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function sqlDateTime(date: Date) {
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

/** Create a token row and return the raw token (for the email link). */
export async function createMagicLink(email: string, nextPath: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MINUTES * 60_000);

  await requirePool().query(
    `INSERT INTO magic_links (id, email, token_hash, next_path, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
    [randomUUID(), email.trim().toLowerCase(), hashMagicToken(token), nextPath.slice(0, 200), sqlDateTime(expiresAt)],
  );

  return { token, expiresAt };
}

export type MagicLinkResult =
  | { ok: true; email: string; nextPath: string }
  | { ok: false; reason: "invalid" | "expired" | "used" };

/** Validate + burn a magic-link token. */
export async function consumeMagicLink(token: string): Promise<MagicLinkResult> {
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, email, next_path, used_at, expires_at
       FROM magic_links
      WHERE token_hash = ?
      LIMIT 1`,
    [hashMagicToken(token)],
  );

  const row = rows[0];
  if (!row) return { ok: false, reason: "invalid" };
  if (row.used_at) return { ok: false, reason: "used" };
  if (new Date(`${String(row.expires_at).replace(" ", "T")}Z`).getTime() <= Date.now()) {
    return { ok: false, reason: "expired" };
  }

  await pool.query("UPDATE magic_links SET used_at = UTC_TIMESTAMP() WHERE id = ?", [row.id]);
  return { ok: true, email: String(row.email), nextPath: String(row.next_path || "/dashboard") };
}

/** Housekeeping: drop links older than a day. */
export async function pruneMagicLinks() {
  try {
    await requirePool().query("DELETE FROM magic_links WHERE created_at < (UTC_TIMESTAMP() - INTERVAL 1 DAY)");
  } catch {
    // Never block a sign-in on cleanup.
  }
}
