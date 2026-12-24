/**
 * Process-local credit counter for demo workspaces.
 *
 * Demo mode has no ledger table, so metered actions accumulate here. The
 * counter is shared by `workspace.ts` (which renders the sidebar meter) and
 * `credits.ts` (which charges actions), so the balance changes everywhere
 * without waiting for a page reload.
 *
 * This module deliberately has no `server-only` import: it only ever runs on
 * the server, but keeping it plain lets both server modules depend on it.
 */

const consumed = new Map<string, number>();

/** Credits consumed during this demo server process for a workspace. */
export function demoCreditsConsumed(workspaceId: string): number {
  return consumed.get(workspaceId) ?? 0;
}

/** Record demo credit usage. No-op for invalid amounts. */
export function addDemoCreditsConsumed(workspaceId: string, amount: number) {
  if (!Number.isFinite(amount) || amount <= 0) return;
  consumed.set(workspaceId, (consumed.get(workspaceId) ?? 0) + amount);
}

/** Apply the live demo counter to a credit state. */
export function liveDemoCreditState(workspaceId: string, baseUsed: number, limit: number | null) {
  const used = Math.max(0, baseUsed) + demoCreditsConsumed(workspaceId);
  return {
    used,
    limit,
    remaining: limit === null ? null : Math.max(0, limit - used),
  };
}
