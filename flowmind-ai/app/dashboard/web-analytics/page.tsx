import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { WebAnalyticsView } from "@/components/web-analytics/web-analytics-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Website analytics" };

export default async function WebAnalyticsPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Website analytics" />;
  return <WebAnalyticsView />;
}
