import { NextResponse } from "next/server";
import { runAgent } from "@/lib/agent-tools";
import { AI_SETUP_HINT, aiConfigured, demoAgentRun } from "@/lib/ai";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { demoAgents } from "@/lib/demo-data";
import { CREDIT_COSTS } from "@/lib/plans";
import { agentRunSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Agent, AgentTask, AgentTool } from "@/lib/types";
import { notifyOwners } from "@/lib/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/agents/:id/run — run one agent task (10 credits).
 * Preflight happens before the model call. Connected mode records the task and
 * updates the agent counters; demo mode returns simulated tool traces.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  const body = await request.json().catch(() => null);
  const parsed = agentRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_task", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const agent = await resolveAgent(ctx, params.id, parsed.data.agent);
  if (!agent) {
    return NextResponse.json({ error: "not_found", message: "Agent not found." }, { status: 404 });
  }
  if (agent.status === "paused" && !ctx.demo) {
    return NextResponse.json({ error: "agent_paused", message: "Resume this agent before running tasks." }, { status: 409 });
  }

  const required = CREDIT_COSTS.agent_task;
  const preflight = checkCredits(ctx, required);
  if (!preflight.ok) {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `An agent task costs ${required} credits and you have ${preflight.remaining ?? 0} left. Nothing ran or was charged.`,
        required,
        remaining: preflight.remaining,
      },
      { status: 402 },
    );
  }

  const input = parsed.data.input;
  let output = "";
  let steps: AgentTask["steps"] = [];

  try {
    if (ctx.demo) {
      const simulated = demoAgentRun({
        agentName: agent.name,
        goal: agent.goal,
        tools: agent.tools as AgentTool[],
        input,
      });
      output = simulated.output;
      steps = simulated.steps;
    } else {
      if (!aiConfigured()) {
        return NextResponse.json({ error: "ai_unavailable", message: `${AI_SETUP_HINT} Nothing ran or was charged.` }, { status: 503 });
      }
      const run = await runAgent({
        workspaceId: ctx.workspace.id,
        name: agent.name,
        goal: agent.goal,
        model: agent.model,
        tools: agent.tools as AgentTool[],
        input,
      });
      output = run.output;
      steps = run.steps;
    }
  } catch (error) {
    return NextResponse.json(
      { error: "agent_failed", message: error instanceof Error ? error.message : "The agent failed. Nothing was charged." },
      { status: 502 },
    );
  }

  const charge = await consumeCredits(ctx, {
    action: "agent_task",
    metadata: { agent_id: params.id, agent_name: agent.name },
  });

  const task: AgentTask = {
    id: ctx.demo ? `task_demo_${crypto.randomUUID()}` : crypto.randomUUID(),
    agentId: params.id,
    input,
    output,
    status: "success",
    creditsUsed: required,
    steps,
    createdAt: new Date().toISOString(),
  };

  if (!ctx.demo) {
    const db = createDbClient();
    if (db) {
      await db.from("agent_tasks").insert({
        id: task.id,
        workspace_id: ctx.workspace.id,
        agent_id: params.id,
        input: task.input,
        output: task.output,
        status: task.status,
        credits_used: task.creditsUsed,
        steps: task.steps,
        created_by: ctx.user.id,
      });

      const { data: row } = await db
        .from("agents")
        .select("tasks_completed, credits_used")
        .eq("workspace_id", ctx.workspace.id)
        .eq("id", params.id)
        .maybeSingle();

      if (row) {
        await db
          .from("agents")
          .update({
            tasks_completed: (row.tasks_completed ?? 0) + 1,
            credits_used: (row.credits_used ?? 0) + required,
          })
          .eq("workspace_id", ctx.workspace.id)
          .eq("id", params.id);
      }
    }
  }

  if (!ctx.demo) {
    void notifyOwners(ctx.workspace.id, "agent_tasks", `${agent.name} finished a task`, `Task: ${input}\n\n${output}`);
  }

  return NextResponse.json({
    task,
    creditsUsed: required,
    creditsRemaining: charge.remaining,
    creditWarning: charge.ok ? undefined : charge.message,
    demo: ctx.demo,
  });
}

async function resolveAgent(
  ctx: Awaited<ReturnType<typeof getWorkspaceContext>>,
  id: string,
  snapshot?: { name: string; goal: string; model?: string; tools?: AgentTool[] },
): Promise<Agent | null> {
  if (ctx.demo) {
    const seeded = demoAgents.find((agent) => agent.id === id);
    if (seeded) return seeded;
    if (!snapshot) return null;
    return {
      id,
      name: snapshot.name,
      goal: snapshot.goal,
      model: snapshot.model ?? "gpt-4o-mini",
      tools: snapshot.tools ?? [],
      status: "active",
      tasksCompleted: 0,
      creditsUsed: 0,
      createdAt: new Date().toISOString(),
    };
  }

  const db = createDbClient();
  if (!db) return null;
  const { data } = await db
    .from("agents")
    .select("id, name, goal, model, tools, status, tasks_completed, credits_used, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    goal: data.goal ?? "",
    model: data.model ?? "gpt-4o-mini",
    tools: data.tools ?? [],
    status: data.status ?? "active",
    tasksCompleted: data.tasks_completed ?? 0,
    creditsUsed: data.credits_used ?? 0,
    createdAt: data.created_at,
  };
}
