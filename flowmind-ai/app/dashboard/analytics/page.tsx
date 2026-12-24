import type { Metadata } from "next";
import { AnalyticsView } from "@/components/analytics/analytics-view";
import { getAnalytics } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const ctx = await getWorkspaceContext();
  const data = await getAnalytics(ctx);
  const plan = planFor(ctx.workspace.planId);

  return (
    <AnalyticsView
      data={data}
      credits={ctx.credits}
      planName={plan.name}
      demo={ctx.demo}
    />
  );
}
