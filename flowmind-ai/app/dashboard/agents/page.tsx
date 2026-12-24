import type { Metadata } from "next";
import { AgentsWorkspace } from "@/components/agents/agents-workspace";
import { getAgents, getAgentTasks } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "AI Agents" };

export default async function AgentsPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const ctx = await getWorkspaceContext();
  const [agents, tasks] = await Promise.all([getAgents(ctx), getAgentTasks(ctx)]);
  const plan = planFor(ctx.workspace.planId);

  return (
    <AgentsWorkspace
      initialAgents={agents}
      initialTasks={tasks}
      demo={ctx.demo}
      role={ctx.role}
      planName={plan.name}
      agentLimit={plan.agents}
      openNew={searchParams.new === "1"}
    />
  );
}
