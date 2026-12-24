"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  Download,
  Mail,
  Sparkles,
  TrendingUp,
  Workflow,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { CreditsAreaChart, CreditDonut, RunsBarChart } from "@/components/dashboard/charts";
import { CREDIT_COSTS, CREDIT_LABELS } from "@/lib/plans";
import { cn, formatCompact, formatNumber, percent } from "@/lib/utils";
import type { AnalyticsData, DailyUsage } from "@/lib/types";

const RANGES = [7, 14] as const;

export function AnalyticsView({
  data,
  credits,
  planName,
  demo,
}: {
  data: AnalyticsData;
  credits: { used: number; limit: number | null; remaining: number | null };
  planName: string;
  demo: boolean;
}) {
  const [days, setDays] = useState<(typeof RANGES)[number]>(14);

  const usage: DailyUsage[] = useMemo(
    () => (data.usage.length > days ? data.usage.slice(-days) : data.usage),
    [data.usage, days],
  );

  const totals = useMemo(
    () => ({
      credits: usage.reduce((sum, day) => sum + day.credits, 0),
      runs: usage.reduce((sum, day) => sum + day.runs, 0),
      messages: usage.reduce((sum, day) => sum + day.messages, 0),
      emails: usage.reduce((sum, day) => sum + day.emails, 0),
    }),
    [usage],
  );

  const breakdownTotal = data.creditBreakdown.reduce((sum, item) => sum + item.value, 0);
  const busiestDay = usage.reduce(
    (best, day) => (day.credits > best.credits ? day : best),
    usage[0] ?? { date: "—", credits: 0, runs: 0, messages: 0, emails: 0 },
  );

  function exportCsv() {
    if (typeof window === "undefined") return;
    const header = "date,credits,runs,messages,emails";
    const rows = usage.map((day) => [day.date, day.credits, day.runs, day.messages, day.emails].join(","));
    const blob = new Blob([[header, ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ai-automation-analytics-${days}d.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${usage.length} days of analytics`);
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Analytics"
        description="Understand where credits go, which workflows earn their keep, and how every AI action performs."
        actions={
          <>
            <div className="flex items-center gap-1 rounded-lg border border-black/[0.08] bg-[#f9fafb] p-0.5">
              {RANGES.map((range) => (
                <button
                  key={range}
                  onClick={() => setDays(range)}
                  className={cn(
                    "rounded-md px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                    days === range ? "bg-black/[0.06] text-foreground" : "text-muted-foreground hover:text-[#1f2a47]",
                  )}
                >
                  {range}d
                </button>
              ))}
            </div>
            <Button variant="outline" size="sm" onClick={exportCsv}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
          </>
        }
      />

      {demo && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.05] px-4 py-2.5 text-[11px] text-amber-700/80">
          <Sparkles className="h-3.5 w-3.5" />
          Analytics is showing seeded demo activity. Run a workflow, chat with a bot or score a lead to shift your live
          credit balance.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={`Credits used · ${days}d`}
          value={formatNumber(totals.credits)}
          icon={Zap}
          tone="indigo"
          trend={demo ? 9 : undefined}
          trendLabel={`${planName} plan · ${formatNumber(credits.used)} this month`}
          progress={credits.limit ? percent(credits.used, credits.limit) : 22}
        />
        <StatCard
          label="Workflow runs"
          value={formatCompact(totals.runs)}
          icon={Workflow}
          tone="violet"
          trend={demo ? 14 : undefined}
          trendLabel={`Busiest day: ${busiestDay.date}`}
        />
        <StatCard
          label="Chat messages"
          value={formatCompact(totals.messages)}
          icon={Bot}
          tone="sky"
          trend={demo ? 21 : undefined}
          trendLabel="Across every connected channel"
        />
        <StatCard
          label="Emails touched"
          value={formatCompact(totals.emails)}
          icon={Mail}
          tone="fuchsia"
          trend={demo ? -3 : undefined}
          trendLabel="Campaign and workflow sends"
        />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Credit consumption</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Metered AI actions · last {days} days
              </p>
            </div>
            <Badge variant="violet">
              <TrendingUp className="h-2.5 w-2.5" /> {formatCompact(totals.credits)} credits
            </Badge>
          </CardHeader>
          <CardContent className="pt-0">
            <CreditsAreaChart data={usage} height={264} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>What uses credits</CardTitle>
            <p className="text-[11px] text-muted-foreground">Current billing period</p>
          </CardHeader>
          <CardContent className="pt-0">
            <CreditDonut data={data.creditBreakdown} height={196} />
            <div className="mt-3 space-y-2">
              {data.creditBreakdown.map((item) => (
                <div key={item.name} className="flex items-center gap-2 text-[11px]">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
                  <span className="flex-1 truncate text-muted-foreground">{item.name}</span>
                  <span className="font-medium">{formatCompact(item.value)}</span>
                  <span className="w-9 text-right text-[10px] text-muted-foreground">
                    {breakdownTotal ? Math.round((item.value / breakdownTotal) * 100) : 0}%
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Volume by day</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">Workflow runs and chatbot messages</p>
            </div>
            <Button asChild variant="ghost" size="sm">
              <Link href="/dashboard/workflows">
                Workflows <ArrowUpRight className="h-3 w-3" />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="pt-0">
            <RunsBarChart data={usage} height={240} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Credit cost reference</CardTitle>
            <p className="text-[11px] text-muted-foreground">Charged only after the action succeeds</p>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {(
              ["chatbot_message", "ai_node_run", "agent_task", "ai_lead_score", "embedding_job", "email_send"] as const
            ).map((action) => (
              <div
                key={action}
                className="flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#fbfbfc] px-2.5 py-2"
              >
                <span className="text-[11px] text-muted-foreground">{CREDIT_LABELS[action]}</span>
                <Badge variant={CREDIT_COSTS[action] === 0 ? "secondary" : "default"} className="text-[9px]">
                  {CREDIT_COSTS[action] === 0 ? "Free" : `${CREDIT_COSTS[action]} cr`}
                </Badge>
              </div>
            ))}
            <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">
              Exhausted credits block work before it starts with a 402 upgrade prompt — no partial charge.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div>
            <CardTitle>Top workflows</CardTitle>
            <p className="mt-1 text-[11px] text-muted-foreground">Ranked by lifetime runs</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/workflows">
              <BarChart3 className="h-3.5 w-3.5" /> All workflows
            </Link>
          </Button>
        </CardHeader>
        <CardContent className="pt-0">
          {data.topWorkflows.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              No workflow runs yet. Run your first workflow to start building history.
            </p>
          ) : (
            <div className="space-y-1">
              {data.topWorkflows.map((workflow, index) => (
                <Link
                  key={workflow.id}
                  href={`/dashboard/workflows/${workflow.id}`}
                  className="flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-[#f9fafb]"
                >
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-black/[0.08] bg-[#f9fafb] text-[10px] font-semibold text-muted-foreground">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{workflow.name}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <Progress value={workflow.successRate} className="h-1 w-24" />
                      <span className="text-[9px] text-muted-foreground">{workflow.successRate}% success</span>
                    </div>
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className="text-[11px] font-medium">{formatNumber(workflow.runs)}</p>
                    <p className="text-[9px] text-muted-foreground">runs</p>
                  </div>
                  <div className="w-20 text-right">
                    <p className="text-[11px] font-medium text-[#187adc]">{formatCompact(workflow.credits)}</p>
                    <p className="text-[9px] text-muted-foreground">credits</p>
                  </div>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40" />
                </Link>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
