import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  BrainCircuit,
  CreditCard,
  Mail,
  MessageSquare,
  Play,
  Plus,
  Sparkles,
  Users,
  Workflow,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { EmptyState } from "@/components/dashboard/empty-state";
import { CreditsAreaChart } from "@/components/dashboard/charts";
import { getChatbots, getDashboardData } from "@/lib/data";
import { getWorkspaceContext } from "@/lib/workspace";
import { PLAN_LIST, planFor } from "@/lib/plans";
import { cn, formatCompact, formatNumber, percent, relativeTime } from "@/lib/utils";
import type { ActivityItem } from "@/lib/types";

export const metadata: Metadata = { title: "Overview" };

const activityStyles: Record<ActivityItem["type"], { icon: typeof Workflow; tone: string }> = {
  workflow: { icon: Workflow, tone: "border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]" },
  chatbot: { icon: MessageSquare, tone: "border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]" },
  email: { icon: Mail, tone: "border-fuchsia-400/20 bg-fuchsia-500/10 text-fuchsia-300" },
  crm: { icon: Users, tone: "border-sky-400/20 bg-sky-500/10 text-sky-300" },
  agent: { icon: BrainCircuit, tone: "border-emerald-200 bg-emerald-50 text-emerald-600" },
  billing: { icon: CreditCard, tone: "border-amber-400/20 bg-amber-500/10 text-amber-300" },
};

function UsageRow({ label, used, limit }: { label: string; used: number; limit: number | null }) {
  const pct = limit === null ? 12 : percent(used, limit);
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">
          {formatNumber(used)}
          <span className="text-muted-foreground"> / {limit === null ? "∞" : formatNumber(limit)}</span>
        </span>
      </div>
      <Progress value={pct} className="mt-1.5 h-1.5" />
    </div>
  );
}

export default async function DashboardOverviewPage() {
  const ctx = await getWorkspaceContext();
  const [data, chatbots] = await Promise.all([getDashboardData(ctx), getChatbots(ctx)]);
  const plan = planFor(ctx.workspace.planId);
  const { stats } = data;
  const firstName = ctx.user.name.split(" ")[0];

  const upgradePlan = ctx.workspace.planId === "free" ? PLAN_LIST[1] : ctx.workspace.planId === "pro" ? PLAN_LIST[2] : null;

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      {ctx.demo && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.05] px-4 py-2.5 text-[11px] text-amber-700/80 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5" />
            You&apos;re exploring a seeded demo workspace. Connect your MySQL database to use your own data.
          </span>
          <Link href="/dashboard/integrations" className="font-medium text-amber-700 hover:underline">
            Configure integrations →
          </Link>
        </div>
      )}

      <PageHeader
        title={`Good ${new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, ${firstName}`}
        description="Here's what your automations did while you were away. Every AI action and credit is accounted for."
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/analytics">
                View analytics <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/dashboard/workflows?new=1">
                <Plus className="h-3.5 w-3.5" /> New workflow
              </Link>
            </Button>
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Credits used"
          value={formatNumber(ctx.credits.used)}
          icon={Zap}
          tone="indigo"
          trend={ctx.demo ? 12 : undefined}
          trendLabel={ctx.credits.limit ? `of ${formatCompact(ctx.credits.limit)} this month` : "Unlimited plan"}
          progress={ctx.credits.limit ? percent(ctx.credits.used, ctx.credits.limit) : 24}
        />
        <StatCard
          label="Active workflows"
          value={`${stats.activeWorkflows}`}
          icon={Workflow}
          tone="violet"
          trend={ctx.demo ? 8 : undefined}
          trendLabel={`${stats.workflowLimit === null ? "Unlimited" : stats.workflowLimit} allowed on ${plan.name}`}
          progress={stats.workflowLimit ? percent(stats.activeWorkflows, stats.workflowLimit) : 30}
        />
        <StatCard
          label="Chatbot messages"
          value={formatCompact(stats.chatbotMessages)}
          icon={Bot}
          tone="sky"
          trend={ctx.demo ? 23 : undefined}
          trendLabel="across all channels"
        />
        <StatCard
          label="Emails sent"
          value={formatCompact(stats.emailsSent)}
          icon={Mail}
          tone="fuchsia"
          trend={ctx.demo ? -4 : undefined}
          trendLabel={ctx.demo ? `${stats.openRate || 58.9}% open rate` : stats.openRate ? `${stats.openRate}% opened` : "delivered to date"}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm">Credits consumed</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">Last 14 days across workflows, chatbots and agents</p>
            </div>
            <Badge variant="success" className="gap-1">
              <span className="h-1 w-1 rounded-full bg-emerald-400" /> Live
            </Badge>
          </CardHeader>
          <CardContent className="pt-0">
            <CreditsAreaChart data={data.usage} height={250} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm">Plan usage</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">{plan.name} plan · {ctx.demo ? "renews in 18 days" : "credits reset monthly"}</p>
            </div>
            <Badge variant="violet">{plan.name}</Badge>
          </CardHeader>
          <CardContent className="space-y-3.5 pt-0">
            <UsageRow label="AI credits" used={ctx.credits.used} limit={ctx.credits.limit} />
            <UsageRow label="Active workflows" used={stats.activeWorkflows} limit={plan.workflows} />
            <UsageRow label="Chatbots" used={chatbots.length} limit={plan.chatbots} />
            <UsageRow label="Emails this month" used={stats.emailsThisMonth} limit={plan.emails} />
            <div className="rounded-xl border border-black/[0.06] bg-[#f9fafb] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">Credit balance</span>
                <span className="text-xs font-semibold">
                  {ctx.credits.limit === null ? "Unlimited" : `${formatNumber(ctx.credits.remaining ?? 0)} left`}
                </span>
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                {ctx.credits.limit === null
                  ? "Your Business plan has no credit limits."
                  : `AI actions pause when you hit ${formatCompact(ctx.credits.limit)} credits. Upgrade for more.`}
              </p>
              <Button asChild size="sm" className="mt-2.5 w-full" variant={upgradePlan ? "default" : "outline"}>
                <Link href="/dashboard/billing">
                  {upgradePlan ? `Upgrade to ${upgradePlan.name}` : "Manage billing"}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="text-sm">Recent activity</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">A full audit trail of every AI action</p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/analytics">View all</Link>
            </Button>
          </CardHeader>
          <CardContent className="pt-0">
            {data.activity.length === 0 ? (
              <EmptyState
                icon={Play}
                title="No activity yet"
                description="Run a workflow or chat with a bot and activity will show up here."
                action="Open workflows"
                href="/dashboard/workflows"
                className="py-10"
              />
            ) : (
              <div className="space-y-0.5">
                {data.activity.slice(0, 6).map((item) => {
                  const style = activityStyles[item.type] ?? activityStyles.workflow;
                  return (
                    <div
                      key={item.id}
                      className="flex items-start gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-[#fbfbfc]"
                    >
                      <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border", style.tone)}>
                        <style.icon className="h-3.5 w-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{item.title}</p>
                        <p className="truncate text-[10px] text-muted-foreground">{item.description}</p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <span className="text-[9px] text-muted-foreground">{relativeTime(item.createdAt)}</span>
                        {item.credits ? (
                          <span className="rounded-full border border-[#3f7bf7]/15 bg-[#3f7bf7]/[0.07] px-1.5 py-0.5 text-[8px] text-[#187adc]">
                            {item.credits} cr
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Quick actions</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 pt-0">
              {[
                { label: "New workflow", icon: Workflow, href: "/dashboard/workflows?new=1" },
                { label: "New chatbot", icon: Bot, href: "/dashboard/chatbots?new=1" },
                { label: "New campaign", icon: Mail, href: "/dashboard/email?new=1" },
                { label: "New agent", icon: BrainCircuit, href: "/dashboard/agents?new=1" },
              ].map((action) => (
                <Link
                  key={action.label}
                  href={action.href}
                  className="group flex flex-col gap-2 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 transition-colors hover:border-[#3f7bf7]/25 hover:bg-[#f7f8fa]"
                >
                  <action.icon className="h-4 w-4 text-[#187adc]" />
                  <span className="text-[11px] font-medium">{action.label}</span>
                  <ArrowUpRight className="h-3 w-3 text-muted-foreground/40 transition-colors group-hover:text-[#187adc]" />
                </Link>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
              <CardTitle className="text-sm">Recent workflows</CardTitle>
              <Link href="/dashboard/workflows" className="text-[10px] text-[#187adc] hover:text-[#187adc]">
                All →
              </Link>
            </CardHeader>
            <CardContent className="space-y-1 pt-0">
              {data.recentWorkflows.length === 0 ? (
                <p className="py-5 text-center text-[11px] text-muted-foreground">No workflows yet.</p>
              ) : (
                data.recentWorkflows.map((workflow) => (
                  <Link
                    key={workflow.id}
                    href={`/dashboard/workflows/${workflow.id}`}
                    className="flex items-center gap-2 rounded-lg p-2 transition-colors hover:bg-[#f9fafb]"
                  >
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-black/[0.08] bg-[#f9fafb]">
                      <Workflow className="h-3.5 w-3.5 text-[#5f5fd0]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium">{workflow.name}</p>
                      <p className="text-[9px] text-muted-foreground">
                        {formatCompact(workflow.runCount)} runs · {workflow.successRate}% success
                      </p>
                    </div>
                    <Badge
                      variant={workflow.status === "active" ? "success" : workflow.status === "paused" ? "warning" : "secondary"}
                      className="shrink-0 text-[8px]"
                    >
                      {workflow.status}
                    </Badge>
                  </Link>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
