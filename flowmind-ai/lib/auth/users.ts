import "server-only";

import { randomUUID } from "node:crypto";
import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { requirePool } from "@/lib/db/pool";

/**
 * User records + workspace bootstrap.
 *
 * New users get a Free workspace, an owner membership and an active Free
 * subscription — the MySQL equivalent of the old `handle_new_user` trigger.
 * Invited users (whose row was pre-created by the invite endpoint) are claimed
 * instead: their existing membership is activated and no extra workspace is
 * created.
 */

export interface UserRow {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  password_hash: string | null;
  google_id: string | null;
}

const USER_COLUMNS = "id, email, name, avatar_url, password_hash, google_id";

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT ${USER_COLUMNS} FROM users WHERE email = ? LIMIT 1`,
    [email.trim().toLowerCase()],
  );
  return (rows[0] as UserRow | undefined) ?? null;
}

export async function findUserById(id: string): Promise<UserRow | null> {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = ? LIMIT 1`,
    [id],
  );
  return (rows[0] as UserRow | undefined) ?? null;
}

export async function findUserByGoogleId(googleId: string): Promise<UserRow | null> {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT ${USER_COLUMNS} FROM users WHERE google_id = ? LIMIT 1`,
    [googleId],
  );
  return (rows[0] as UserRow | undefined) ?? null;
}

/**
 * Create a user, or claim a placeholder row created by an invitation.
 * Returns `created: false` when there was already a fully registered account.
 */
export async function upsertUser(input: {
  email: string;
  name: string;
  passwordHash?: string;
  googleId?: string;
  avatarUrl?: string | null;
}): Promise<{ user: UserRow; created: boolean; claimed: boolean }> {
  const pool = requirePool();
  const email = input.email.trim().toLowerCase();
  const existing = await findUserByEmail(email);

  if (existing) {
    const claimed = !existing.password_hash && !existing.google_id;
    if (claimed) {
      await pool.query(
        `UPDATE users
            SET name = ?,
                password_hash = COALESCE(?, password_hash),
                google_id = COALESCE(?, google_id),
                avatar_url = COALESCE(?, avatar_url),
                email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP())
          WHERE id = ?`,
        [
          input.name || existing.name,
          input.passwordHash ?? null,
          input.googleId ?? null,
          input.avatarUrl ?? null,
          existing.id,
        ],
      );
    }
    const user = await findUserById(existing.id);
    return { user: user ?? existing, created: false, claimed };
  }

  const id = randomUUID();
  await pool.query(
    `INSERT INTO users (id, email, name, avatar_url, password_hash, google_id, email_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
    [id, email, input.name, input.avatarUrl ?? null, input.passwordHash ?? null, input.googleId ?? null],
  );

  const user = await findUserById(id);
  return { user: user as UserRow, created: true, claimed: false };
}

/** Link a Google identity to an existing account (or leave it as-is). */
export async function linkGoogleAccount(userId: string, googleId: string, avatarUrl?: string | null) {
  await requirePool().query(
    `UPDATE users
        SET google_id = COALESCE(google_id, ?),
            avatar_url = COALESCE(avatar_url, ?),
            email_verified_at = COALESCE(email_verified_at, UTC_TIMESTAMP())
      WHERE id = ?`,
    [googleId, avatarUrl ?? null, userId],
  );
}

function slugify(input: string) {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "workspace";
}

async function uniqueSlug(connection: PoolConnection, base: string, userId: string) {
  const suffix = userId.replace(/-/g, "").slice(0, 6);
  const candidate = `${base.slice(0, 40)}-${suffix}`;
  const [rows] = await connection.query<RowDataPacket[]>(
    "SELECT id FROM workspaces WHERE slug = ? LIMIT 1",
    [candidate],
  );
  if (rows.length === 0) return candidate;
  return `${base.slice(0, 32)}-${randomUUID().slice(0, 8)}`;
}

/** A new workspace with `user` as owner on the Free plan. Returns its id. */
async function insertWorkspace(connection: PoolConnection, user: UserRow, name: string, slugSource: string) {
  const workspaceId = randomUUID();
  const slug = await uniqueSlug(connection, slugify(slugSource), user.id);

  await connection.query("INSERT INTO workspaces (id, name, slug) VALUES (?, ?, ?)", [workspaceId, name, slug]);
  await connection.query(
    `INSERT INTO members (id, workspace_id, user_id, email, full_name, role, status)
     VALUES (?, ?, ?, ?, ?, 'owner', 'active')`,
    [randomUUID(), workspaceId, user.id, user.email, user.name || user.email.split("@")[0]],
  );

  const [planRows] = await connection.query<RowDataPacket[]>("SELECT id FROM plans WHERE slug = 'free' LIMIT 1");
  if (planRows.length > 0) {
    await connection.query(
      `INSERT INTO subscriptions (id, workspace_id, plan_id, status)
       VALUES (?, ?, ?, 'active')`,
      [randomUUID(), workspaceId, planRows[0].id],
    );
  }
  return workspaceId;
}

export async function createWorkspace(user: UserRow, name: string) {
  const connection = await requirePool().getConnection();
  try {
    await connection.beginTransaction();
    const workspaceId = await insertWorkspace(connection, user, name, name);
    await connection.commit();
    return workspaceId;
  } catch (error) {
    await connection.rollback().catch(() => undefined);
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Guarantee the user belongs to a workspace.
 *
 * Existing invitations are activated first. Only users with no membership get
 * a brand-new Free workspace.
 */
export async function ensureMembership(user: UserRow) {
  const pool = requirePool();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [invites] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM members WHERE user_id = ? AND status = 'invited' FOR UPDATE",
      [user.id],
    );

    if (invites.length > 0) {
      await connection.query(
        `UPDATE members
            SET status = 'active',
                full_name = COALESCE(NULLIF(full_name, ''), ?),
                email = ?
          WHERE user_id = ? AND status = 'invited'`,
        [user.name || user.email, user.email, user.id],
      );
      await connection.commit();
      return;
    }

    const [existing] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM members WHERE user_id = ? LIMIT 1",
      [user.id],
    );
    if (existing.length > 0) {
      await connection.commit();
      return;
    }

    const displayName = user.name || user.email.split("@")[0] || "Founder";
    await insertWorkspace(connection, user, `${displayName}'s workspace`, displayName);

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
