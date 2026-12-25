import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { ProjectsView } from "@/components/projects/projects-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Projects" />;
  return <ProjectsView role={ctx.role} />;
}
