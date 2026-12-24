import "server-only";

import {
  addDemoCreditsConsumed,
  demoCreditsConsumed,
  liveDemoCreditState,
} from "./demo-credits";
import { consumeCreditsTx } from "./db/credits";
import { CREDIT_COSTS, type CreditAction } from "./plans";
import type { WorkspaceContext } from "./types";

/**
 * Server-side credit accounting.
 *
 * Every metered AI action is checked *before* any provider call happens. If
 * the workspace cannot afford it we return `{ ok: false, ... }` and the API
 * responds with HTTP 402, so no work runs and nothing is charged.
 *
 * Demo workspaces keep a process-local usage counter. Connected workspaces
 * write to `credits_ledger` through a locked MySQL transaction, which performs
 * the balance check and insert atomically.
 */

export interface CreditCheck {
  ok: boolean;
  required: number;
  remaining: number | null;
  limit: number | null;
}

export interface CreditCharge extends CreditCheck {
  /** True when a ledger row was actually written. */
  charged: boolean;
  reason?: "credits_exhausted" | "ledger_error";
  message?: string;
}

/**
 * `getWorkspaceContext()` already folds the demo counter into `credits.used`,
 * so subtract it first to recover the seeded base. This keeps the function
 * idempotent no matter whether callers pass a live or a base context.
 */
function demoBaseUsed(ctx: WorkspaceContext) {
  return Math.max(0, ctx.credits.used - demoCreditsConsumed(ctx.workspace.id));
}

export function getCreditBalance(ctx: WorkspaceContext) {
  if (ctx.demo) {
    return liveDemoCreditState(ctx.workspace.id, demoBaseUsed(ctx), ctx.credits.limit);
  }
  const limit = ctx.credits.limit;
  if (limit === null) return { used: ctx.credits.used, limit, remaining: null };
  return { used: ctx.credits.used, limit, remaining: Math.max(0, limit - ctx.credits.used) };
}

export function checkCredits(ctx: WorkspaceContext, required: number): CreditCheck {
  const { remaining, limit } = getCreditBalance(ctx);
  if (!Number.isFinite(required) || required <= 0) {
    return { ok: true, required: 0, remaining, limit };
  }
  if (limit === null) return { ok: true, required, remaining: null, limit };
  return { ok: remaining !== null && remaining >= required, required, remaining, limit };
}

/** Cost of an action, optionally multiplied (e.g. 3 AI nodes in a workflow). */
export function actionCost(action: CreditAction, units = 1) {
  return CREDIT_COSTS[action] * Math.max(0, Math.floor(units));
}

function exhausted(ctx: WorkspaceContext, required: number, remaining?: number | null): CreditCharge {
  const balance = getCreditBalance(ctx);
  return {
    ok: false,
    charged: false,
    required,
    remaining: remaining ?? balance.remaining,
    limit: balance.limit,
    reason: "credits_exhausted",
  };
}

/**
 * Check and charge a metered action.
 *
 * `units` lets a workflow run charge once for N AI nodes. Only call this after
 * the billable work has succeeded, so failed runs never charge.
 */
export async function consumeCredits(
  ctx: WorkspaceContext,
  {
    action,
    units = 1,
    metadata,
  }: {
    action: CreditAction;
    units?: number;
    metadata?: Record<string, unknown>;
  },
): Promise<CreditCharge> {
  const amount = actionCost(action, units);
  const check = checkCredits(ctx, amount);

  if (!check.ok) return exhausted(ctx, amount);
  if (amount === 0) return { ...check, charged: false };

  if (ctx.demo) {
    // Recover the seeded base *before* incrementing, otherwise the returned
    // balance would be one action behind.
    const baseUsed = demoBaseUsed(ctx);
    addDemoCreditsConsumed(ctx.workspace.id, amount);
    const balance = liveDemoCreditState(ctx.workspace.id, baseUsed, ctx.credits.limit);
    return { ok: true, charged: true, required: amount, remaining: balance.remaining, limit: balance.limit };
  }

  const result = await consumeCreditsTx(ctx.workspace.id, amount, action, metadata ?? {});

  if (!result.ok) {
    if (result.reason === "credits_exhausted") {
      return exhausted(ctx, amount, result.remaining ?? check.remaining);
    }
    return {
      ok: false,
      charged: false,
      required: amount,
      remaining: check.remaining,
      limit: check.limit,
      reason: "ledger_error",
      message: result.message,
    };
  }

  return {
    ok: true,
    charged: true,
    required: amount,
    remaining: result.remaining,
    limit: check.limit,
  };
}
