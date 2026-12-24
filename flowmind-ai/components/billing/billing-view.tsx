"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  BrainCircuit,
  CalendarClock,
  Check,
  CreditCard,
  Crown,
  Download,
  Gauge,
  Loader2,
  Mail,
  Receipt,
  ShieldCheck,
  Sparkles,
  Users,
  Workflow,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { PageHeader } from "@/components/dashboard/page-header";
import { CreditsAreaChart, CreditDonut } from "@/components/dashboard/charts";
import { PLAN_LIST, planFor, type PlanId } from "@/lib/plans";
import { cn, formatCurrency, formatDate, formatNumber, percent, relativeTime } from "@/lib/utils";
import type { ActivityItem, AnalyticsData, DailyUsage } from "@/lib/types";

interface InvoiceItem {
  id: string;
  date: string;
  amount: number;
  status: "paid" | "open";
  plan: string;
}

interface UsageCounts {
  workflows: number;
  chatbots: number;
  emails: number;
  agents: number;
  seats: number;
}

interface ApiResponse {
  url?: string;
  demo?: boolean;
  message?: string;
  error?: string;
}

function UsageRow({
  label,
  used,
  limit,
  icon: Icon,
}: {
  label: string;
  used: number;
  limit: number | null;
  icon: React.ElementType;
}) {
  const value = limit === null ? 24 : percent(used, limit);
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <Icon className="h-3 w-3" /> {label}
        </span>
        <span className="font-medium">
          {formatNumber(used)}
          <span className="text-muted-foreground"> / {limit === null ? "∞" : formatNumber(limit)}</span>
        </span>
      </div>
      <Progress value={value} className="mt-1.5 h-1.5" />
    </div>
  );
}

const activityTone: Record<ActivityItem["type"], string> = {
  workflow: "border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]",
  chatbot: "border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]",
  email: "border-fuchsia-400/20 bg-fuchsia-500/10 text-fuchsia-300",
  crm: "border-sky-400/20 bg-sky-500/10 text-sky-300",
  agent: "border-emerald-200 bg-emerald-50 text-emerald-600",
  billing: "border-amber-400/20 bg-amber-500/10 text-amber-300",
};

export function BillingView({
  demo,
  role,
  planId,
  credits,
  usage,
  analytics,
  usageSeries,
  invoices,
  activity,
  checkoutStatus,
  upgradeParam,
}: {
  demo: boolean;
  role: "owner" | "admin" | "member";
  planId: PlanId;
  credits: { used: number; limit: number | null; remaining: number | null };
  usage: UsageCounts;
  analytics: AnalyticsData;
  usageSeries: DailyUsage[];
  invoices: InvoiceItem[];
  activity: ActivityItem[];
  checkoutStatus?: string;
  upgradeParam?: string;
}) {
  const router = useRouter();
  const [loadingPlan, setLoadingPlan] = useState<PlanId | null>(null);
  const [demoCheckout, setDemoCheckout] = useState<{ name: string; price: number } | null>(null);
  const currentPlan = planFor(planId);
  const canManage = role !== "member";
  const currentIndex = PLAN_LIST.findIndex((plan) => plan.id === planId);

  const renewalDate = useMemo(() => {
    const date = new Date();
    date.setMonth(date.getMonth() + 1);
    date.setDate(1);
    return date;
  }, []);

  // Acknowledge Stripe's return URLs and clean the query string.
  useEffect(() => {
    if (!checkoutStatus) return;
    if (checkoutStatus === "success") {
      if (demo) {
        toast.info("Demo workspace: checkout completed in test mode. No live plan change was made.");
      } else {
        toast.success("Checkout complete. Your new plan activates as soon as Stripe confirms the payment.");
      }
      router.refresh();
    } else if (checkoutStatus === "cancelled") {
      toast.info("Checkout cancelled. Your current plan is unchanged.");
    }
    router.replace("/dashboard/billing");
  }, [checkoutStatus, demo, router]);

  // The upgrade dialog deep-links here with ?upgrade=pro.
  useEffect(() => {
    if (!upgradeParam) return;
    const card = document.getElementById(`plan-${upgradeParam}`);
    card?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [upgradeParam]);

  const breakdownTotal = analytics.creditBreakdown.reduce((sum, item) => sum + item.value, 0);

  async function openBillingPortal() {
    try {
      const response = await fetch("/api/billing/portal", { method: "POST" });
      const json: ApiResponse | null = await response.json().catch(() => null);
      if (json?.url) window.location.href = json.url;
      else toast.error(json?.message ?? "Could not open billing management.");
    } catch {
      toast.error("Could not reach the billing service.");
    }
  }

  async function startCheckout(target: PlanId) {
    if (target === "free") {
      toast.info("Downgrades are handled by support so we can keep your data intact.");
      return;
    }
    setLoadingPlan(target);
    try {
      const response = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId: target }),
      });
      const json: ApiResponse | null = await response.json().catch(() => null);

      if (!response.ok) {
        toast.error(json?.message ?? "Could not start checkout.");
        return;
      }
      if (json?.url) {
        window.location.href = json.url;
        return;
      }
      if (json?.demo) {
        setDemoCheckout({ name: planFor(target).name, price: planFor(target).price });
        toast.info(json.message ?? "Demo workspace: Stripe checkout is disabled.");
        return;
      }
      toast.error("Stripe did not return a checkout URL.");
    } catch {
      toast.error("Could not reach the billing service.");
    } finally {
      setLoadingPlan(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Billing & usage"
        description="Manage your plan, watch credit burn and keep every AI action accounted for."
        actions={
          <>
            {!demo && canManage && planId !== "free" ? (
              <Button variant="outline" size="sm" onClick={openBillingPortal}>
                Manage or cancel subscription
              </Button>
            ) : null}
            <Button asChild variant="outline" size="sm">
              <a href="mailto:sales@ai-automation-services.io?subject=AI Automation%20plan%20question">
                Talk to sales
              </a>
            </Button>
            <Button asChild size="sm">
              <Link href="/dashboard/analytics">
                Usage analytics <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </Button>
          </>
        }
      />

      {demo && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.05] px-4 py-2.5 text-[11px] text-amber-700/80">
          <Sparkles className="h-3.5 w-3.5" />
          Demo workspace: checkout and invoices are simulated. Add Stripe keys and connect MySQL to enable real billing.
        </div>
      )}

      {/* Current plan */}
      <Card className="relative overflow-hidden border-[#3f7bf7]/20 bg-gradient-to-br from-indigo-500/[0.11] via-violet-500/[0.06] to-transparent p-5">
        <div className="pointer-events-none absolute -right-16 -top-24 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-xl">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="violet">
                <Crown className="h-2.5 w-2.5" /> {currentPlan.name} plan
              </Badge>
              <Badge variant="success">Active</Badge>
              {demo ? <Badge variant="warning">Demo billing</Badge> : null}
            </div>
            <h3 className="mt-3 text-2xl font-semibold tracking-tight">
              {currentPlan.price === 0 ? "Free forever" : `${formatCurrency(currentPlan.price)} / month`}
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{currentPlan.tagline}</p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CalendarClock className="h-3 w-3" /> Renews {formatDate(renewalDate)}
              </span>
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3 w-3" /> {currentPlan.credits === null ? "Unlimited credits" : `${formatNumber(currentPlan.credits)} credits / month`}
              </span>
            </div>
          </div>

          <div className="w-full max-w-sm rounded-xl border border-black/[0.08] bg-white/70 p-4">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-muted-foreground">Credits this month</span>
              <span className="font-semibold">
                {formatNumber(credits.used)}
                <span className="font-normal text-muted-foreground">
                  {" "}
                  / {credits.limit === null ? "∞" : formatNumber(credits.limit)}
                </span>
              </span>
            </div>
            <Progress value={credits.limit === null ? 18 : percent(credits.used, credits.limit)} className="mt-2 h-1.5" />
            <div className="mt-2 flex items-center justify-between text-[10px] text-muted-foreground">
              <span>
                {credits.limit === null
                  ? "No limits on your plan"
                  : `${formatNumber(Math.max(0, credits.remaining ?? 0))} credits remaining`}
              </span>
              <Link href="/dashboard/analytics" className="text-[#187adc] hover:text-[#187adc]">
                Breakdown →
              </Link>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[10px]">
              {[
                ["Workflows", usage.workflows, currentPlan.workflows],
                ["Chatbots", usage.chatbots, currentPlan.chatbots],
                ["Emails / mo", usage.emails, currentPlan.emails],
                ["Seats", usage.seats, currentPlan.seats],
              ].map(([label, used, limit]) => (
                <div key={String(label)} className="rounded-lg border border-black/[0.06] bg-[#fbfbfc] px-2 py-1.5">
                  <p className="text-muted-foreground">{label}</p>
                  <p className="mt-0.5 font-medium">
                    {formatNumber(used as number)}
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      / {limit === null ? "∞" : formatNumber(limit as number)}
                    </span>
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {!canManage && (
        <p className="mt-3 text-[11px] text-muted-foreground">
          You&apos;re a member on this workspace. Ask an owner or admin to change the plan.
        </p>
      )}

      {/* Plans */}
      <div className="mt-6">
        <div className="mb-3 flex items-end justify-between">
          <div>
            <h3 className="text-sm font-semibold">Plans</h3>
            <p className="mt-0.5 text-[11px] text-muted-foreground">
              Upgrade for more credits, workflows and seats. Changes take effect immediately.
            </p>
          </div>
          <span className="hidden text-[10px] text-muted-foreground sm:block">Billed monthly · cancel anytime</span>
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          {PLAN_LIST.map((plan, index) => {
            const current = plan.id === planId;
            const isUpgrade = index > currentIndex;
            const isDowngrade = index < currentIndex;
            return (
              <Card
                key={plan.id}
                id={`plan-${plan.id}`}
                className={cn(
                  "relative flex flex-col p-5 transition-colors",
                  current
                    ? "border-[#3f7bf7]/30 bg-[#3f7bf7]/[0.05]"
                    : plan.highlighted
                      ? "border-violet-400/25 bg-violet-500/[0.04]"
                      : "hover:border-white/[0.14]",
                  upgradeParam === plan.id && !current && "ring-1 ring-indigo-400/40",
                )}
              >
                {plan.highlighted ? (
                  <Badge variant="violet" className="absolute -top-2.5 left-4">
                    Most popular
                  </Badge>
                ) : null}
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-sm font-semibold">{plan.name}</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{plan.tagline}</p>
                  </div>
                  {current ? <Badge variant="success">Current</Badge> : null}
                </div>
                <p className="mt-4 text-2xl font-semibold tracking-tight">
                  {plan.price === 0 ? "$0" : formatCurrency(plan.price)}
                  <span className="text-xs font-normal text-muted-foreground"> / mo</span>
                </p>
                <ul className="mt-4 flex-1 space-y-1.5">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2 text-[11px] text-muted-foreground">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Button
                  className="mt-4 w-full"
                  variant={current ? "outline" : plan.highlighted ? "default" : "outline"}
                  disabled={current || !canManage || loadingPlan !== null || isDowngrade || plan.id === "free"}
                  onClick={() => startCheckout(plan.id)}
                >
                  {loadingPlan === plan.id ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Opening checkout…
                    </>
                  ) : current ? (
                    "Current plan"
                  ) : isDowngrade ? (
                    "Contact support"
                  ) : plan.id === "free" ? (
                    "Included"
                  ) : (
                    <>
                      {isUpgrade ? "Upgrade" : "Switch"} to {plan.name} <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  )}
                </Button>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Usage */}
      <div className="mt-6 grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-start justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Credit burn</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">Last 14 days across all metered AI actions</p>
            </div>
            <Badge variant="violet">
              <Zap className="h-2.5 w-2.5" /> {formatNumber(credits.used)} used
            </Badge>
          </CardHeader>
          <CardContent className="pt-0">
            <CreditsAreaChart data={usageSeries} height={236} />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Plan limits</CardTitle>
            <p className="text-[11px] text-muted-foreground">Current period</p>
          </CardHeader>
          <CardContent className="space-y-3.5 pt-0">
            <UsageRow label="AI credits" used={credits.used} limit={credits.limit} icon={Zap} />
            <UsageRow label="Workflows" used={usage.workflows} limit={currentPlan.workflows} icon={Workflow} />
            <UsageRow label="Chatbots" used={usage.chatbots} limit={currentPlan.chatbots} icon={Bot} />
            <UsageRow label="Emails this month" used={usage.emails} limit={currentPlan.emails} icon={Mail} />
            <UsageRow label="AI agents" used={usage.agents} limit={currentPlan.agents} icon={BrainCircuit} />
            <UsageRow label="Workspace seats" used={usage.seats} limit={currentPlan.seats} icon={Users} />
          </CardContent>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Where credits go</CardTitle>
            <p className="text-[11px] text-muted-foreground">By metered action</p>
          </CardHeader>
          <CardContent className="pt-0">
            <CreditDonut data={analytics.creditBreakdown} height={190} />
            <div className="mt-3 space-y-2">
              {analytics.creditBreakdown.map((item) => (
                <div key={item.name} className="flex items-center gap-2 text-[11px]">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
                  <span className="flex-1 truncate text-muted-foreground">{item.name}</span>
                  <span className="font-medium">{formatNumber(item.value)}</span>
                  <span className="w-9 text-right text-[10px] text-muted-foreground">
                    {breakdownTotal ? Math.round((item.value / breakdownTotal) * 100) : 0}%
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle>Billing history</CardTitle>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {demo ? "Seeded invoices for the demo workspace" : "Invoices from your payment provider"}
              </p>
            </div>
            <Receipt className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="pt-0">
            {invoices.length === 0 ? (
              <div className="rounded-xl border border-dashed border-black/[0.08] px-4 py-8 text-center">
                <p className="text-xs font-medium">No invoices yet</p>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  {currentPlan.price === 0
                    ? "You're on the Free plan. Upgrades will show invoices here."
                    : "Invoices appear here after Stripe confirms a payment."}
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                {invoices.map((invoice) => (
                  <div
                    key={invoice.id}
                    className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-[#fbfbfc]"
                  >
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-black/[0.08] bg-[#f9fafb]">
                      <Receipt className="h-3.5 w-3.5 text-[#187adc]" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium">
                        {invoice.plan} plan · {formatDate(invoice.date)}
                      </p>
                      <p className="font-mono text-[9px] text-muted-foreground">{invoice.id}</p>
                    </div>
                    <Badge variant={invoice.status === "paid" ? "success" : "warning"} className="text-[9px]">
                      {invoice.status}
                    </Badge>
                    <span className="w-16 text-right text-[11px] font-medium">{formatCurrency(invoice.amount)}</span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => toast.info("Invoice PDFs are available once a billing provider is connected.")}
                    >
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
          <div>
            <CardTitle>Recent metered activity</CardTitle>
            <p className="mt-1 text-[11px] text-muted-foreground">Every credit charge is tied to a real action</p>
          </div>
          <Button asChild variant="ghost" size="sm">
            <Link href="/dashboard/analytics">Open analytics</Link>
          </Button>
        </CardHeader>
        <CardContent className="pt-0">
          {activity.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">No activity yet this period.</p>
          ) : (
            <div className="space-y-0.5">
              {activity.slice(0, 8).map((item) => (
                <div key={item.id} className="flex items-start gap-3 rounded-lg px-2 py-2.5 hover:bg-[#fbfbfc]">
                  <span className={cn("mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border", activityTone[item.type])}>
                    <Gauge className="h-3.5 w-3.5" />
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
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Demo checkout dialog */}
      <Dialog open={demoCheckout !== null} onOpenChange={(open) => !open && setDemoCheckout(null)}>
        <DialogContent>
          <DialogHeader>
            <div className="mb-1 grid h-10 w-10 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08]">
              <CreditCard className="h-5 w-5 text-[#187adc]" />
            </div>
            <DialogTitle>Billing is in demo mode</DialogTitle>
            <DialogDescription>
              {demoCheckout
                ? `${demoCheckout.name} is ${formatCurrency(demoCheckout.price)}/month. This workspace is not connected to Stripe, so no card was charged and the plan was not changed.`
                : "This workspace is not connected to Stripe."}
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl border border-black/[0.08] bg-[#f9fafb] p-3 text-[11px] leading-relaxed text-muted-foreground">
            Add <span className="font-mono text-[10px]">STRIPE_SECRET_KEY</span>,{" "}
            <span className="font-mono text-[10px]">STRIPE_PRICE_PRO</span>,{" "}
            <span className="font-mono text-[10px]">STRIPE_PRICE_BUSINESS</span>,{" "}
            <span className="font-mono text-[10px]">STRIPE_WEBHOOK_SECRET</span> and{" "}
            <span className="font-mono text-[10px]">NEXT_PUBLIC_APP_URL</span> to enable live checkout and webhook
            activation.
          </div>
          <DialogFooter>
            <Button onClick={() => setDemoCheckout(null)}>Got it</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
