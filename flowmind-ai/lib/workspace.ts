import "server-only";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { isDbConfigured } from "./db/config";
import { requirePool } from "./db/pool";
import { WORKSPACE_COOKIE } from "./auth/cookie";
import { getSessionUser } from "./auth/session";
import { ensureMembership, findUserById } from "./auth/users";
import { demoContext } from "./demo-data";
import { liveDemoCreditState } from "./demo-credits";
import { planFor } from "./plans";
import type { MemberRole, WorkspaceContext } from "./types";

/**
 * Demo credits are seeded in `demoContext` and then incremented by calls to
 * `consumeCredits`. Recomputing here makes the sidebar meter reflect usage
 * immediately after a chat, workflow run or agent task.
 */
function withLiveDemoCredits(ctx: WorkspaceContext): WorkspaceContext {
  return {
    ...ctx,
    credits: liveDemoCreditState(ctx.workspace.id, ctx.credits.used, ctx.credits.limit),
  };
}

function toIso(value: unknown): string {
  if (typeof value !== "string") return new Date().toISOString();
  if (value.endsWith("Z")) return value;
  return `${value.replace(" ", "T")}Z`;
}

function monthStartUtc() {
  const now = new Date();
  const pad = (value: number) => (value < 10 ? `0${value}` : String(value));
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-01 00:00:00`;
}

interface MembershipRow extends RowDataPacket {
  role: MemberRole;
  workspace_id: string;
  name: string;
  slug: string;
  workspace_created_at: string;
}

/**
 * Resolve the signed-in user's workspace + plan + credit usage.
 *
 * Demo mode: returns seeded data so the whole product is navigable.
 * Connected mode: validates the MySQL session cookie, reads the membership the
 * user switched to (else their first), its plan and this month's credit ledger.
 */
export async function getWorkspaceContext(): Promise<WorkspaceContext> {
  if (!isDbConfigured()) return withLiveDemoCredits(demoContext);

  const sessionUser = await getSessionUser();
  if (!sessionUser) redirect("/login");

  const sessionUserId = sessionUser.id;
  const pool = requirePool();
  const preferred = (await cookies()).get(WORKSPACE_COOKIE)?.value ?? "";

  async function loadMembership() {
    const [rows] = await pool.query<MembershipRow[]>(
      `SELECT m.role, w.id AS workspace_id, w.name, w.slug, w.created_at AS workspace_created_at
         FROM members m
         JOIN workspaces w ON w.id = m.workspace_id
        WHERE m.user_id = ? AND m.status = 'active'
        ORDER BY (w.id = ?) DESC, m.created_at ASC
        LIMIT 1`,
      [sessionUserId, preferred],
    );
    return rows[0] ?? null;
  }

  try {
    let membership = await loadMembership();

    // Defensive: a user who somehow has no workspace gets one now.
    if (!membership) {
      const user = await findUserById(sessionUser.id);
      if (user) {
        await ensureMembership(user);
        membership = await loadMembership();
      }
    }

    if (!membership) {
      return withLiveDemoCredits({ ...demoContext, user: sessionUser, demo: true });
    }

    const [subscriptionRows] = await pool.query<RowDataPacket[]>(
      `SELECT p.slug
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
        WHERE s.workspace_id = ? AND s.status IN ('active', 'trialing')
        ORDER BY s.created_at DESC
        LIMIT 1`,
      [membership.workspace_id],
    );

    const plan = planFor(subscriptionRows[0]?.slug as string | undefined);

    const [ledgerRows] = await pool.query<RowDataPacket[]>(
      `SELECT COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS used
         FROM credits_ledger
        WHERE workspace_id = ? AND created_at >= ?`,
      [membership.workspace_id, monthStartUtc()],
    );

    const used = Number(ledgerRows[0]?.used ?? 0);
    const limit = plan.credits;

    return {
      demo: false,
      user: sessionUser,
      workspace: {
        id: membership.workspace_id,
        name: membership.name,
        slug: membership.slug,
        planId: plan.id,
        createdAt: toIso(membership.workspace_created_at),
      },
      role: membership.role,
      credits: {
        used,
        limit,
        remaining: limit === null ? null : Math.max(0, limit - used),
      },
    };
  } catch {
    // Never take the dashboard down because of a transient query problem.
    return withLiveDemoCredits({ ...demoContext, user: sessionUser, demo: true });
  }
}

export interface WorkspaceChoice {
  id: string;
  name: string;
  role: MemberRole;
  invited: boolean;
}

/** Every workspace the user can open, including invitations not yet accepted. */
export async function listWorkspaces(userId: string): Promise<WorkspaceChoice[]> {
  if (!isDbConfigured()) return [];
  const [rows] = await requirePool().query<MembershipRow[]>(
    `SELECT m.role, m.status, w.id AS workspace_id, w.name
       FROM members m JOIN workspaces w ON w.id = m.workspace_id
      WHERE m.user_id = ? AND m.status IN ('active', 'invited')
      ORDER BY m.created_at ASC`,
    [userId],
  );
  return rows.map((row) => ({
    id: row.workspace_id,
    name: row.name,
    role: row.role,
    invited: row.status === "invited",
  }));
}

export async function requireRole(allowed: MemberRole[]) {
  const ctx = await getWorkspaceContext();
  if (!allowed.includes(ctx.role)) {
    throw new Error("You do not have permission to perform this action.");
  }
  return ctx;
}
