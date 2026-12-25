import type { Metadata } from "next";
import { BillingView } from "@/components/billing/billing-view";
import {
  getAgents,
  getAnalytics,
  getChatbots,
  getDashboardData,
  getEmailUsage,
  getMembers,
  getWorkflows,
} from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Billing & usage" };

function demoInvoices(planName: string, price: number) {
  if (price === 0) return [];
  const now = new Date();
  return Array.from({ length: 3 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - index, 1);
    return {
      id: `in_demo_${date.getFullYear()}${String(date.getMonth() + 1).padStart(2, "0")}`,
      date: date.toISOString(),
      amount: price,
      status: "paid" as const,
      plan: planName,
    };
  });
}

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const ctx = await getWorkspaceContext();
  const plan = planFor(ctx.workspace.planId);

  const [workflows, chatbots, emails, agents, members, analytics, dashboard] = await Promise.all([
    getWorkflows(ctx),
    getChatbots(ctx),
    getEmailUsage(ctx),
    getAgents(ctx),
    getMembers(ctx),
    getAnalytics(ctx),
    getDashboardData(ctx),
  ]);

  const checkoutStatus = typeof query.checkout === "string" ? query.checkout : undefined;
  const upgradeParam = typeof query.upgrade === "string" ? query.upgrade : undefined;

  return (
    <BillingView
      demo={ctx.demo}
      role={ctx.role}
      planId={ctx.workspace.planId}
      credits={ctx.credits}
      usage={{
        workflows: workflows.filter((workflow) => workflow.status === "active").length,
        chatbots: chatbots.length,
        emails,
        agents: agents.length,
        seats: members.length,
      }}
      analytics={analytics}
      usageSeries={analytics.usage}
      invoices={ctx.demo ? demoInvoices(plan.name, plan.price) : []}
      activity={dashboard.activity}
      checkoutStatus={checkoutStatus}
      upgradeParam={upgradeParam}
    />
  );
}
