import { NextResponse } from "next/server";
import { getWorkflows, mapWorkflow } from "@/lib/data";
import { demoWorkflows } from "@/lib/demo-data";
import { planFor } from "@/lib/plans";
import { workflowWriteSchema, firstIssue } from "@/lib/schemas";
import { getTemplate } from "@/lib/workflow-templates";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Workflow } from "@/lib/types";

export const dynamic = "force-dynamic";

const WORKFLOW_COLUMNS =
  "id, name, description, status, definition, run_count, success_rate, credits_used, updated_at";

/** List every workflow in the current workspace. */
export async function GET() {
  const ctx = await getWorkspaceContext();
  const workflows = await getWorkflows(ctx);
  return NextResponse.json({ workflows, demo: ctx.demo });
}

/**
 * Create a workflow from the builder payload or a starter template.
 * Plan limits are enforced only for *active* workflows, matching the pricing
 * page ("3 active workflows").
 */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = workflowWriteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_workflow", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const { name, description, status } = parsed.data;
  const definition = parsed.data.definition ?? getTemplate(parsed.data.templateId).definition;
  const plan = planFor(ctx.workspace.planId);

  if (status === "active" && plan.workflows !== null) {
    const active = ctx.demo
      ? demoWorkflows.filter((workflow) => workflow.status === "active").length
      : await countActiveWorkflows(ctx.workspace.id);
    if (active >= plan.workflows) {
      return NextResponse.json(
        {
          error: "workflow_limit",
          message: `Your ${plan.name} plan includes ${plan.workflows} active workflows. Pause one or upgrade to add more.`,
          limit: plan.workflows,
        },
        { status: 403 },
      );
    }
  }

  if (ctx.demo) {
    const workflow: Workflow = {
      id: `wf_demo_${crypto.randomUUID()}`,
      name,
      description,
      status,
      definition,
      runCount: 0,
      successRate: 0,
      creditsUsed: 0,
      updatedAt: new Date().toISOString(),
    };
    return NextResponse.json({ workflow, demo: true }, { status: 201 });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("workflows")
    .insert({
      workspace_id: ctx.workspace.id,
      name,
      description,
      status,
      definition,
      created_by: ctx.user.id,
    })
    .select(WORKFLOW_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: "create_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ workflow: mapWorkflow(data) }, { status: 201 });
}

async function countActiveWorkflows(workspaceId: string) {
  const db = createDbClient();
  if (!db) return 0;
  const { count } = await db
    .from("workflows")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  return count ?? 0;
}
