import "server-only";

import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { requirePool } from "./pool";

/**
 * Atomic, month-scoped credit metering for MySQL.
 *
 * Mirrors the old `consume_credits()` Postgres function:
 *   1. Lock the workspace row so concurrent requests cannot both pass the
 *      balance check (`SELECT ... FOR UPDATE`).
 *   2. Resolve the active plan, falling back to Free.
 *   3. Sum this calendar month's spend.
 *   4. Reject the charge when it would exceed the plan allowance.
 *   5. Insert a negative ledger row and return the remaining balance.
 */

export interface ConsumeSuccess {
  ok: true;
  /** Remaining credits, or null for unlimited plans. */
  remaining: number | null;
}

export interface ConsumeFailure {
  ok: false;
  reason: "credits_exhausted" | "workspace_not_found" | "ledger_error";
  message: string;
  remaining?: number | null;
}

export type ConsumeResult = ConsumeSuccess | ConsumeFailure;

function pad(value: number) {
  return value < 10 ? `0${value}` : String(value);
}

/** MySQL DATETIME (UTC) for the first instant of the current month. */
function monthStartUtc() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-01 00:00:00`;
}

/** MySQL DATETIME (UTC) for right now. */
function nowUtc() {
  const now = new Date();
  return (
    `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} ` +
    `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`
  );
}

/** One email as this month's spend passes 80% and again at 100%. */
function warnAtThreshold(workspaceId: string, before: number, after: number, limit: number) {
  const crossed = [1, 0.8].find((share) => before < limit * share && after >= limit * share);
  if (!crossed) return;
  void import("../notify").then(({ notifyOwners }) =>
    notifyOwners(
      workspaceId,
      "credits",
      crossed === 1 ? "Your AI credits are used up" : "80% of your AI credits are used",
      `${after} of ${limit} credits have been used this month.`,
    ),
  );
}

export async function consumeCreditsTx(
  workspaceId: string,
  amount: number,
  reason: string,
  metadata: Record<string, unknown> = {},
): Promise<ConsumeResult> {
  if (!Number.isFinite(amount) || amount < 0) {
    return { ok: false, reason: "ledger_error", message: "Invalid credit amount." };
  }

  const pool = requirePool();
  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const [workspaceRows] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM workspaces WHERE id = ? FOR UPDATE",
      [workspaceId],
    );
    if (workspaceRows.length === 0) {
      await connection.rollback();
      return { ok: false, reason: "workspace_not_found", message: "Workspace not found." };
    }

    const [planRows] = await connection.query<RowDataPacket[]>(
      `SELECT p.credits_per_month
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
        WHERE s.workspace_id = ?
          AND s.status IN ('active', 'trialing')
        ORDER BY s.created_at DESC
        LIMIT 1`,
      [workspaceId],
    );

    let limit: number | null;
    if (planRows.length > 0) {
      limit = planRows[0].credits_per_month === null ? null : Number(planRows[0].credits_per_month);
    } else {
      const [freeRows] = await connection.query<RowDataPacket[]>(
        "SELECT credits_per_month FROM plans WHERE slug = 'free' LIMIT 1",
      );
      limit =
        freeRows.length > 0 && freeRows[0].credits_per_month !== null
          ? Number(freeRows[0].credits_per_month)
          : 1000;
    }

    const [usedRows] = await connection.query<RowDataPacket[]>(
      `SELECT COALESCE(SUM(CASE WHEN amount < 0 THEN -amount ELSE 0 END), 0) AS used
         FROM credits_ledger
        WHERE workspace_id = ? AND created_at >= ?`,
      [workspaceId, monthStartUtc()],
    );
    const used = Number(usedRows[0]?.used ?? 0);
    const remainingBefore = limit === null ? null : Math.max(0, limit - used);

    if (amount === 0) {
      await connection.commit();
      return { ok: true, remaining: remainingBefore };
    }

    if (limit !== null && used + amount > limit) {
      await connection.rollback();
      return {
        ok: false,
        reason: "credits_exhausted",
        message: `credits_exhausted: ${used} used of ${limit} monthly credits, ${amount} requested`,
        remaining: remainingBefore,
      };
    }

    await connection.query(
      `INSERT INTO credits_ledger (id, workspace_id, amount, reason, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [randomUUID(), workspaceId, -amount, reason, JSON.stringify(metadata ?? {}), nowUtc()],
    );

    await connection.commit();
    if (limit !== null) warnAtThreshold(workspaceId, used, used + amount, limit);
    return { ok: true, remaining: limit === null ? null : Math.max(0, limit - used - amount) };
  } catch (error) {
    try {
      await connection.rollback();
    } catch {
      // The connection may already be gone; nothing useful to do here.
    }
    return {
      ok: false,
      reason: "ledger_error",
      message: error instanceof Error ? error.message : "Could not record credit usage.",
    };
  } finally {
    connection.release();
  }
}
