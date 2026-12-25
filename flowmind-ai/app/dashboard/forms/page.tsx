import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { FormsView } from "@/components/forms/forms-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Forms" };

export default async function FormsPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Forms" />;
  return <FormsView />;
}
