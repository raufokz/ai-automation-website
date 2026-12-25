import type { Metadata } from "next";
import { WorkflowList } from "@/components/workflow/workflow-list";
import { getWorkflows } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { TEMPLATE_SUMMARIES } from "@/lib/workflow-templates";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Workflows" };

export default async function WorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const ctx = await getWorkspaceContext();
  const workflows = await getWorkflows(ctx);
  const plan = planFor(ctx.workspace.planId);

  return (
    <WorkflowList
      initialWorkflows={workflows}
      demo={ctx.demo}
      planName={plan.name}
      workflowLimit={plan.workflows}
      templates={TEMPLATE_SUMMARIES}
      openNew={query.new === "1"}
    />
  );
}
