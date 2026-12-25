import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { TablesView } from "@/components/tables/tables-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Tables" };

export default async function TablesPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Tables" />;
  return <TablesView />;
}
