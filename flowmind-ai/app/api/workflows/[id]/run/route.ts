import { NextResponse } from "next/server";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { getWorkflow } from "@/lib/data";
import { demoWorkflows } from "@/lib/demo-data";
import { CREDIT_COSTS } from "@/lib/plans";
import { runWorkflow } from "@/lib/run-workflow";
import { firstIssue, workflowRunSchema } from "@/lib/schemas";
import { getWorkspaceContext } from "@/lib/workspace";
import { persistRun } from "@/lib/workflow-runs";
import type { Workflow } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Manually run a workflow.
 *
 * Credit policy:
 * 1. Preflight-check the balance for every AI node in the graph.
 * 2. Return 402 before any provider call when the workspace is short.
 * 3. Only charge for AI nodes that actually executed successfully.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  const body = await request.json().catch(() => ({}));
  const parsed = workflowRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_definition", message: firstIssue(parsed.error) }, { status: 400 });
  }

  let workflow: Workflow | null = null;
  if (ctx.demo) {
    workflow = demoWorkflows.find((item) => item.id === params.id) ?? null;
  } else {
    workflow = await getWorkflow(ctx, params.id);
    if (!workflow) {
      return NextResponse.json({ error: "not_found", message: "Workflow not found." }, { status: 404 });
    }
  }

  const definition = parsed.data.definition ?? workflow?.definition;
  if (!definition) {
    return NextResponse.json(
      { error: "missing_definition", message: "Save the workflow before running it." },
      { status: 400 },
    );
  }

  const aiNodes = definition.nodes.filter((node) => node.data.kind === "ai").length;
  const required = aiNodes * CREDIT_COSTS.ai_node_run;
  const preflight = checkCredits(ctx, required);

  if (!preflight.ok) {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `This run needs ${required} credits but only ${preflight.remaining ?? 0} remain. Nothing was executed or charged.`,
        required,
        remaining: preflight.remaining,
      },
      { status: 402 },
    );
  }

  const result = await runWorkflow(definition, {
    demo: ctx.demo,
    workspaceId: ctx.demo ? undefined : ctx.workspace.id,
    workflowId: workflow?.id,
    aiBudget: preflight.remaining === null ? undefined : Math.floor(preflight.remaining / CREDIT_COSTS.ai_node_run),
    trigger: parsed.data.trigger ?? "manual",
  });

  // Charge only the AI nodes that ran (failed runs still pay for completed AI work).
  const charge =
    result.aiNodesRun > 0
      ? await consumeCredits(ctx, {
          action: "ai_node_run",
          units: result.aiNodesRun,
          metadata: { workflow_id: params.id, workflow_name: workflow?.name, trigger: parsed.data.trigger ?? "manual" },
        })
      : null;

  const startedAt = new Date().toISOString();
  const runId = ctx.demo ? `run_demo_${crypto.randomUUID()}` : crypto.randomUUID();
  const run = {
    id: runId,
    workflowId: params.id,
    status: result.status,
    trigger: parsed.data.trigger ?? "manual",
    startedAt,
    durationMs: result.durationMs,
    creditsUsed: result.creditsUsed,
    logs: result.logs,
  };

  if (!ctx.demo) {
    await persistRun({
      workspaceId: ctx.workspace.id,
      runId,
      workflow,
      run,
      result,
    });
  }

  return NextResponse.json({
    logs: result.logs,
    run,
    creditsUsed: result.creditsUsed,
    creditsRemaining: charge?.remaining ?? preflight.remaining,
    charged: charge?.charged ?? false,
    creditWarning: charge && !charge.ok ? charge.message ?? "Credit usage could not be recorded." : undefined,
    demo: ctx.demo,
  });
}
