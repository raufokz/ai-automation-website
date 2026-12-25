import { NextResponse } from "next/server";
import { demoWorkflows } from "@/lib/demo-data";
import { mapWorkflow } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { firstIssue, workflowPatchSchema } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const WORKFLOW_COLUMNS =
  "id, name, description, status, definition, run_count, success_rate, credits_used, updated_at";

/** Update name, description, status or the graph definition. */
export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = workflowPatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_workflow", message: firstIssue(parsed.error) }, { status: 400 });
  }

  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "empty_patch", message: "Nothing to update." }, { status: 400 });
  }

  if (ctx.demo) {
    const seed = demoWorkflows.find((workflow) => workflow.id === params.id);
    const workflow = {
      ...(seed ?? {
        id: params.id,
        name: "Untitled workflow",
        description: "",
        status: "draft" as const,
        definition: { nodes: [], edges: [] },
        runCount: 0,
        successRate: 0,
        creditsUsed: 0,
        updatedAt: new Date().toISOString(),
      }),
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    return NextResponse.json({ workflow, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data: existing, error: readError } = await db
    .from("workflows")
    .select("id, status")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .maybeSingle();

  if (readError) {
    return NextResponse.json({ error: "read_failed", message: readError.message }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: "not_found", message: "Workflow not found." }, { status: 404 });
  }

  if (parsed.data.status === "active" && existing.status !== "active") {
    const plan = planFor(ctx.workspace.planId);
    const { count } = await db
      .from("workflows")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", ctx.workspace.id)
      .eq("status", "active");
    if (plan.workflows !== null && (count ?? 0) >= plan.workflows) {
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

  const { data, error } = await db
    .from("workflows")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .select(WORKFLOW_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ workflow: mapWorkflow(data) });
}

/** Delete a workflow. Only owners and admins can do this. */
export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return NextResponse.json(
      { error: "forbidden", message: "Only owners and admins can delete workflows." },
      { status: 403 },
    );
  }

  if (ctx.demo) {
    return NextResponse.json({ ok: true, deleted: params.id, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { error, count } = await db
    .from("workflows")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }
  if (!count) {
    return NextResponse.json({ error: "not_found", message: "Workflow not found." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, deleted: params.id });
}
