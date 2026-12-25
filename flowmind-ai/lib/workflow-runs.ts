import "server-only";

import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { mailConfigured, sendWorkflowFailureEmail } from "./auth/mail";
import { createDbClient } from "./db/client";
import { consumeCreditsTx } from "./db/credits";
import { requirePool } from "./db/pool";
import { notificationPrefs } from "./notify";
import { CREDIT_COSTS } from "./plans";
import { rateLimited } from "./rate-limit";
import { runWorkflow, type ResumeState } from "./run-workflow";
import type { RunLogEntry, Workflow } from "./types";

/** Recording workflow runs, shared by manual, webhook and scheduled runs. */

export async function persistRun({
  workspaceId,
  runId,
  workflow,
  run,
  result,
}: {
  workspaceId: string;
  runId: string;
  workflow: Workflow | null;
  run: { status: "success" | "failed"; trigger: string; durationMs: number; creditsUsed: number; logs: RunLogEntry[] };
  result: { error?: string; creditsUsed: number };
}) {
  const db = createDbClient();
  if (!db || !workflow) return;

  await db.from("workflow_runs").insert({
    id: runId,
    workspace_id: workspaceId,
    workflow_id: workflow.id,
    status: run.status,
    trigger: run.trigger,
    started_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
    duration_ms: run.durationMs,
    credits_used: run.creditsUsed,
    logs: run.logs,
    error: result.error ?? null,
  });

  const previousRuns = workflow.runCount ?? 0;
  const nextRuns = previousRuns + 1;
  const previousWins = ((workflow.successRate ?? 0) / 100) * previousRuns;
  const nextRate = ((previousWins + (run.status === "success" ? 1 : 0)) / nextRuns) * 100;

  await db
    .from("workflows")
    .update({
      run_count: nextRuns,
      success_rate: Number(nextRate.toFixed(2)),
      credits_used: (workflow.creditsUsed ?? 0) + result.creditsUsed,
      last_run_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .eq("id", workflow.id);

  const how = run.trigger === "manual" ? "Manual" : `Triggered (${run.trigger.replace(/_/g, " ")})`;
  await db.from("activities").insert({
    workspace_id: workspaceId,
    type: "workflow",
    title: run.status === "success" ? `${workflow.name} completed` : `${workflow.name} failed`,
    description:
      run.status === "success"
        ? `${how} run finished in ${run.durationMs}ms and used ${result.creditsUsed} credits.`
        : result.error ?? "A workflow step failed.",
    metadata: { credits: result.creditsUsed, workflow_id: workflow.id, run_id: runId },
  });
}

/**
 * Run a saved workflow with no signed-in user (webhook, form, schedule):
 * check the workspace can pay, execute, charge for AI steps that ran, record.
 */
export async function runTriggeredWorkflow({
  workspaceId,
  workflow,
  trigger,
  input,
  resume,
}: {
  workspaceId: string;
  workflow: Workflow;
  trigger: string;
  input?: Record<string, unknown>;
  resume?: ResumeState;
}): Promise<{ ran: false; reason: string } | { ran: true; runId: string; status: "success" | "failed" }> {
  const aiNodes = workflow.definition.nodes.filter((node) => node.data.kind === "ai").length;
  const required = aiNodes * CREDIT_COSTS.ai_node_run;
  let aiBudget = Infinity;
  if (required > 0) {
    const balance = await consumeCreditsTx(workspaceId, 0, "ai_node_run");
    if (!balance.ok || (balance.remaining !== null && balance.remaining < required)) {
      return { ran: false, reason: "credits_exhausted" };
    }
    if (balance.remaining !== null) aiBudget = Math.floor(balance.remaining / CREDIT_COSTS.ai_node_run);
  }

  const result = await runWorkflow(workflow.definition, {
    demo: false,
    workspaceId,
    workflowId: workflow.id,
    trigger,
    input,
    resume,
    aiBudget,
  });
  const runId = randomUUID();

  if (result.creditsUsed > 0) {
    await consumeCreditsTx(workspaceId, result.creditsUsed, "ai_node_run", {
      workflow_id: workflow.id,
      workflow_name: workflow.name,
      trigger,
    });
  }

  await persistRun({
    workspaceId,
    runId,
    workflow,
    run: {
      status: result.status,
      trigger,
      durationMs: result.durationMs,
      creditsUsed: result.creditsUsed,
      logs: result.logs,
    },
    result,
  });

  // At most one alert per workflow per hour, however often it is triggered.
  if (
    result.status === "failed" &&
    mailConfigured() &&
    (await notificationPrefs(workspaceId)).workflow_failures &&
    !rateLimited(`alert:${workflow.id}`, 1, 3600)
  ) {
    const [owners] = await requirePool().query<RowDataPacket[]>(
      `SELECT u.email FROM members m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = ? AND m.role = 'owner' AND m.status = 'active' LIMIT 5`,
      [workspaceId],
    );
    for (const owner of owners) {
      await sendWorkflowFailureEmail(String(owner.email), workflow.name, result.error ?? "A step failed.");
    }
  }

  return { ran: true, runId, status: result.status };
}
