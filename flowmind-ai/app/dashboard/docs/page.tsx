import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { DocsView } from "@/components/docs/docs-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Docs" };

export default async function DocsPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Docs" />;
  return <DocsView />;
}
