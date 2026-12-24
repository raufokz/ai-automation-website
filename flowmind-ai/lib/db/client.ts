import "server-only";

import { isDbConfigured } from "./config";
import { consumeCreditsTx } from "./credits";
import { QueryBuilder, type DbError } from "./query-builder";

/**
 * The application-facing database client.
 *
 * `createDbClient()` is a drop-in replacement for the old Supabase server
 * client: route handlers and loaders keep using `db.from(...)` and
 * `db.rpc(...)`. There is no per-request state — workspace scoping is always
 * applied explicitly by the callers with `workspace_id` filters.
 *
 * Both the "user" and "admin" variants use the same MySQL credentials: the app
 * runs on a trusted server (or XAMPP locally), so there is no equivalent of the
 * Supabase service-role key to leak into the browser.
 */

export interface DbClient {
  from<T = any>(table: string): QueryBuilder<T>;
  rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<{ data: T | null; error: DbError | null }>;
}

function createClient(): DbClient {
  return {
    from<T = any>(table: string) {
      return new QueryBuilder<T>(table);
    },
    async rpc<T = any>(fn: string, args: Record<string, unknown> = {}) {
      if (fn !== "consume_credits") {
        return { data: null, error: { message: `Unknown database function: ${fn}` } };
      }

      const result = await consumeCreditsTx(
        String(args.p_workspace_id ?? ""),
        Number(args.p_amount ?? 0),
        String(args.p_reason ?? "other"),
        (args.p_metadata as Record<string, unknown> | undefined) ?? {},
      );

      if (!result.ok) {
        return { data: null, error: { message: result.message, code: result.reason } };
      }
      // -1 is the historical "unlimited" sentinel; keep the RPC contract.
      return { data: (result.remaining === null ? -1 : result.remaining) as T, error: null };
    },
  };
}

/** Request-scoped client (demo mode returns null). */
export function createDbClient(): DbClient | null {
  if (!isDbConfigured()) return null;
  return createClient();
}

/** Privileged client for webhooks and cron jobs (no user session required). */
export function createDbAdminClient(): DbClient | null {
  if (!isDbConfigured()) return null;
  return createClient();
}
