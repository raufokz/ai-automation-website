import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WorkflowBuilder } from "@/components/workflow/workflow-builder";
import { getWorkflow } from "@/lib/data";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Workflow builder" };

export default async function WorkflowBuilderPage({ params }: { params: { id: string } }) {
  const ctx = await getWorkspaceContext();
  const isNew = params.id === "new";
  const workflow = isNew ? null : await getWorkflow(ctx, params.id);
  // Demo workflows created in the browser are stored locally, so the server
  // cannot resolve them. Render the builder and let it hydrate from localStorage.
  const isDemoLocal = ctx.demo && params.id.startsWith("wf_demo_");

  if (!isNew && !workflow && !isDemoLocal) notFound();

  return <WorkflowBuilder workflow={workflow} demo={ctx.demo} workflowId={params.id} />;
}
