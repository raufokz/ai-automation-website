import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { ensureSchema } from "@/lib/db/migrate";
import { lastCronMatch } from "@/lib/cron-expression";
import { mapWorkflow } from "@/lib/data";
import { isDbConfigured } from "@/lib/db/config";
import { sendWeeklyDigests } from "@/lib/notify";
import { requirePool } from "@/lib/db/pool";
import { runTriggeredWorkflow } from "@/lib/workflow-runs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** How far back a missed minute is still run, so a 5-15 minute cron works. */
const LOOKBACK_MS = 15 * 60_000;
const running = new Set<string>();

/**
 * Scheduled workflow worker. Call every 1-15 minutes with
 * `Authorization: Bearer $CRON_SECRET`; it runs each active workflow whose
 * Schedule trigger came due and has not already run for that time.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "cron_not_configured", message: "Set CRON_SECRET to enable scheduled workflows." },
      { status: 503 },
    );
  }
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : request.headers.get("x-cron-secret");
  if (token !== secret) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isDbConfigured()) return NextResponse.json({ error: "db_unavailable" }, { status: 503 });

  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, workspace_id, name, description, status, definition, run_count, success_rate, credits_used, updated_at
       FROM workflows WHERE status = 'active'`,
  );

  const now = new Date();
  const after = new Date(now.getTime() - LOOKBACK_MS);
  const results: { id: string; status: string }[] = [];

  for (const row of rows) {
    try {
      const workflow = mapWorkflow({
        ...row,
        definition: typeof row.definition === "string" ? JSON.parse(row.definition) : row.definition,
      });
      const trigger = workflow.definition.nodes.find(
        (node) => node.data.kind === "trigger" && node.data.subtype === "schedule",
      );
      if (!trigger || running.has(workflow.id)) continue;

      const due = lastCronMatch(
        String(trigger.data.config.cron ?? ""),
        String(trigger.data.config.timezone ?? "UTC"),
        after,
        now,
      );
      if (!due) continue;

      running.add(workflow.id);
      try {
        const [done] = await pool.query<RowDataPacket[]>(
          "SELECT id FROM workflow_runs WHERE workflow_id = ? AND `trigger` = 'schedule' AND started_at >= ? LIMIT 1",
          [workflow.id, due.toISOString().slice(0, 19).replace("T", " ")],
        );
        if (done.length) continue;

        const outcome = await runTriggeredWorkflow({
          workspaceId: String(row.workspace_id),
          workflow,
          trigger: "schedule",
        });
        results.push({ id: workflow.id, status: outcome.ran ? outcome.status : outcome.reason });
      } finally {
        running.delete(workflow.id);
      }
    } catch {
      results.push({ id: String(row.id), status: "error" });
    }
  }

  // Runs that were parked at a delay step and are now due.
  await ensureSchema();
  const [jobs] = await pool.query<RowDataPacket[]>(
    "SELECT id, workspace_id, workflow_id, state FROM workflow_jobs WHERE status = 'waiting' AND resume_at <= UTC_TIMESTAMP() ORDER BY resume_at LIMIT 25",
  );
  for (const job of jobs) {
    // Claim first, so overlapping cron calls cannot run the same job twice.
    const [claim] = await pool.query<ResultSetHeader>(
      "UPDATE workflow_jobs SET status = 'running' WHERE id = ? AND status = 'waiting'",
      [job.id],
    );
    if (!claim.affectedRows) continue;

    let status = "done";
    try {
      const [found] = await pool.query<RowDataPacket[]>(
        `SELECT id, name, description, status, definition, run_count, success_rate, credits_used, updated_at
           FROM workflows WHERE id = ? AND workspace_id = ?`,
        [job.workflow_id, job.workspace_id],
      );
      // A paused workflow drops its waiting runs.
      if (found[0] && found[0].status !== "paused") {
        const workflow = mapWorkflow({
          ...found[0],
          definition: typeof found[0].definition === "string" ? JSON.parse(found[0].definition) : found[0].definition,
        });
        const outcome = await runTriggeredWorkflow({
          workspaceId: String(job.workspace_id),
          workflow,
          trigger: "delay",
          resume: JSON.parse(String(job.state)),
        });
        results.push({ id: workflow.id, status: outcome.ran ? outcome.status : outcome.reason });
      }
    } catch {
      status = "failed";
      results.push({ id: String(job.workflow_id), status: "error" });
    }
    await pool.query("UPDATE workflow_jobs SET status = ? WHERE id = ?", [status, job.id]);
  }

  // Housekeeping that shares this schedule.
  const digests = await sendWeeklyDigests(now).catch(() => 0);
  await pool.query("DELETE FROM page_views WHERE created_at < UTC_TIMESTAMP() - INTERVAL 180 DAY LIMIT 2000").catch(() => {});

  return NextResponse.json({ ran: results.length, results, digests });
}
