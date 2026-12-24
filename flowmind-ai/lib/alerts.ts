import "server-only";

import type { RowDataPacket } from "mysql2";
import { requirePool } from "./db/pool";
import type { WorkspaceContext } from "./types";

export interface Alert {
  id: string;
  title: string;
  detail: string;
  href: string;
}

/** What the header bell shows: low credits and workflow runs that failed this week. */
export async function getAlerts(ctx: WorkspaceContext): Promise<Alert[]> {
  const alerts: Alert[] = [];
  const { used, limit } = ctx.credits;
  if (limit && used / limit >= 0.8) {
    alerts.push({
      id: "credits",
      title: used >= limit ? "Credits used up" : "Credits running low",
      detail: `${Math.round((used / limit) * 100)}% of this month's credits are used.`,
      href: "/dashboard/billing",
    });
  }
  if (ctx.demo) return alerts;

  try {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString().slice(0, 19).replace("T", " ");
    const [rows] = await requirePool().query<RowDataPacket[]>(
      `SELECT r.id, r.error, w.id AS workflow_id, w.name
         FROM workflow_runs r JOIN workflows w ON w.id = r.workflow_id
        WHERE r.workspace_id = ? AND r.status = 'failed' AND r.started_at >= ?
        ORDER BY r.started_at DESC LIMIT 5`,
      [ctx.workspace.id, since],
    );
    rows.forEach((row) =>
      alerts.push({
        id: String(row.id),
        title: `${row.name} failed`,
        detail: String(row.error ?? "A step failed."),
        href: `/dashboard/workflows/${row.workflow_id}`,
      }),
    );
  } catch {
    // The bell must never take the dashboard down.
  }
  return alerts;
}
