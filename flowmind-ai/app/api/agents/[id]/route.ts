import { NextResponse } from "next/server";
import { demoAgents } from "@/lib/demo-data";
import { agentPatchSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Agent } from "@/lib/types";

export const dynamic = "force-dynamic";

const AGENT_COLUMNS = "id, name, goal, model, tools, status, tasks_completed, credits_used, created_at";

function mapAgent(row: any): Agent {
  return {
    id: row.id,
    name: row.name,
    goal: row.goal ?? "",
    model: row.model ?? "gpt-4o-mini",
    tools: row.tools ?? [],
    status: row.status ?? "active",
    tasksCompleted: row.tasks_completed ?? 0,
    creditsUsed: row.credits_used ?? 0,
    createdAt: row.created_at,
  };
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = agentPatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_agent", message: firstIssue(parsed.error) }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "empty_patch", message: "Nothing to update." }, { status: 400 });
  }

  if (ctx.demo) {
    const seed = demoAgents.find((agent) => agent.id === params.id);
    const updated: Agent = {
      ...(seed ?? {
        id: params.id,
        name: "Untitled agent",
        goal: "",
        model: "gpt-4o-mini",
        tools: [],
        status: "active",
        tasksCompleted: 0,
        creditsUsed: 0,
        createdAt: new Date().toISOString(),
      }),
      ...parsed.data,
    };
    return NextResponse.json({ agent: updated, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("agents")
    .update(parsed.data)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .select(AGENT_COLUMNS)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "not_found", message: "Agent not found." }, { status: 404 });
  }

  return NextResponse.json({ agent: mapAgent(data) });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can delete agents." }, { status: 403 });
  }

  if (ctx.demo) return NextResponse.json({ ok: true, deleted: params.id, demo: true });

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { error } = await db
    .from("agents")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deleted: params.id });
}
