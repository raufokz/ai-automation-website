import { NextResponse } from "next/server";
import { getAgents } from "@/lib/data";
import { demoAgents } from "@/lib/demo-data";
import { planFor } from "@/lib/plans";
import { agentWriteSchema, firstIssue } from "@/lib/schemas";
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

export async function GET() {
  const ctx = await getWorkspaceContext();
  const agents = await getAgents(ctx);
  return NextResponse.json({ agents, demo: ctx.demo });
}

export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = agentWriteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_agent", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const plan = planFor(ctx.workspace.planId);
  const existing = ctx.demo ? demoAgents.length : await countAgents(ctx.workspace.id);
  if (plan.agents !== null && existing >= plan.agents) {
    return NextResponse.json(
      {
        error: "agent_limit",
        message: `Your ${plan.name} plan includes ${plan.agents} AI agent${plan.agents === 1 ? "" : "s"}. Upgrade to add more.`,
        limit: plan.agents,
      },
      { status: 403 },
    );
  }

  const { name, goal, model, tools, status } = parsed.data;

  if (ctx.demo) {
    const agent: Agent = {
      id: `agent_demo_${crypto.randomUUID()}`,
      name,
      goal,
      model,
      tools,
      status,
      tasksCompleted: 0,
      creditsUsed: 0,
      createdAt: new Date().toISOString(),
    };
    return NextResponse.json({ agent, demo: true }, { status: 201 });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("agents")
    .insert({
      workspace_id: ctx.workspace.id,
      name,
      goal,
      model,
      tools,
      status,
      created_by: ctx.user.id,
    })
    .select(AGENT_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: "create_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ agent: mapAgent(data) }, { status: 201 });
}

async function countAgents(workspaceId: string) {
  const db = createDbClient();
  if (!db) return 0;
  const { count } = await db
    .from("agents")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return count ?? 0;
}
