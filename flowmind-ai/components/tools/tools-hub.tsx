"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  Gauge,
  Mail,
  Search,
  Sparkles,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EmailPanel } from "@/components/tools/email-panel";
import { KeywordTools } from "@/components/tools/keyword-tools";
import { RepoGrid } from "@/components/tools/repo-grid";
import { SeoPanel } from "@/components/tools/seo-panel";
import { TOOL_PRICING } from "@/lib/tools-catalog";
import type {
  EmailAccountSummary,
  OutreachSendSummary,
  ToolRunSummary,
} from "@/lib/tools";
import { cn, formatNumber } from "@/lib/utils";

interface ToolsHubProps {
  initialTab: string;
  demo: boolean;
  role: string;
  planId: string;
  planName: string;
  credits: { used: number; limit: number | null; remaining: number | null };
  emailUsage: number;
  emailLimit: number | null;
  account: EmailAccountSummary | null;
  encryptionReady: boolean;
  toolRuns: ToolRunSummary[];
  outreach: OutreachSendSummary[];
}

function StatCard({
  icon: Icon,
  label,
  value,
  detail,
  tone = "indigo",
}: {
  icon: typeof Zap;
  label: string;
  value: string;
  detail: string;
  tone?: "indigo" | "emerald" | "amber";
}) {
  return (
    <div className="rounded-2xl border border-black/[0.07] bg-[#f9fafb] p-4 backdrop-blur-xl">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
        <span
          className={cn(
            "grid h-7 w-7 place-items-center rounded-lg",
            tone === "emerald"
              ? "bg-emerald-50 text-emerald-600"
              : tone === "amber"
                ? "bg-amber-500/10 text-amber-300"
                : "bg-[#3f7bf7]/[0.08] text-[#187adc]",
          )}
        >
          <Icon className="h-3.5 w-3.5" />
        </span>
      </div>
      <p className="mt-2 text-xl font-semibold tabular-nums">{value}</p>
      <p className="mt-0.5 text-[10px] text-muted-foreground">{detail}</p>
    </div>
  );
}

function PricingStrip({ planId }: { planId: string }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-300" /> Plans & limits
            </CardTitle>
            <CardDescription className="mt-1">
              Every native tool runs on the same credit and email allowance as the rest of AI Automation.
            </CardDescription>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/billing">
              Billing & usage <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-3">
        {TOOL_PRICING.map((tier) => {
          const current = planId === tier.name.toLowerCase();
          return (
            <div
              key={tier.name}
              className={cn(
                "rounded-2xl border p-4",
                tier.featured
                  ? "border-[#3f7bf7]/30 bg-gradient-to-b from-indigo-500/[0.12] to-violet-500/[0.04]"
                  : "border-black/[0.07] bg-[#fbfbfc]",
              )}
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">{tier.name}</p>
                {current ? <Badge variant="success">Current</Badge> : null}
              </div>
              <p className="mt-1 text-2xl font-semibold">
                ${tier.price}
                <span className="text-xs font-normal text-muted-foreground">/mo</span>
              </p>
              <p className="text-[11px] text-muted-foreground">{tier.tagline}</p>
              <ul className="mt-3 space-y-1.5">
                {tier.limits.map((limit) => (
                  <li key={limit} className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                    <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" /> {limit}
                  </li>
                ))}
              </ul>
              <Button
                asChild
                size="sm"
                variant={tier.featured ? "default" : "outline"}
                className="mt-4 w-full"
              >
                <Link href={current ? "/dashboard/billing" : `/dashboard/billing?upgrade=${tier.name.toLowerCase()}`}>
                  {current ? "Manage plan" : tier.cta}
                </Link>
              </Button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export function ToolsHub({
  initialTab,
  demo,
  role,
  planId,
  planName,
  credits,
  emailUsage,
  emailLimit,
  account,
  encryptionReady,
  toolRuns,
  outreach,
}: ToolsHubProps) {
  const seoRuns = toolRuns.filter((run) => run.tool === "seo_audit");
  const emailRemaining = emailLimit === null ? null : Math.max(0, emailLimit - emailUsage);

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-2xl border border-black/[0.07] bg-gradient-to-br from-indigo-500/[0.10] via-violet-500/[0.05] to-transparent p-5">
        <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold">Tools Hub</h1>
              <Badge variant="success">Native tools live</Badge>
              {demo ? <Badge variant="warning">Demo workspace</Badge> : null}
            </div>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
              Run real SEO audits and real email outreach from one page, then connect the heavier
              self-hosted AI stack with copy-paste setup guides.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard/integrations">
              Provider keys <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          icon={Zap}
          label="Credits left"
          value={credits.limit === null ? "Unlimited" : formatNumber(credits.remaining ?? 0)}
          detail={credits.limit === null ? `${planName} plan` : `${formatNumber(credits.used)} used of ${formatNumber(credits.limit)}`}
        />
        <StatCard
          icon={Mail}
          label="Emails this month"
          value={emailUsage.toLocaleString("en-US")}
          detail={emailRemaining === null ? "Unlimited on your plan" : `${emailRemaining.toLocaleString("en-US")} left`}
          tone="emerald"
        />
        <StatCard
          icon={Gauge}
          label="SEO audits"
          value={String(seoRuns.length)}
          detail="Stored runs this workspace"
          tone="amber"
        />
        <StatCard
          icon={Boxes}
          label="Self-hosted repos"
          value="9"
          detail="Guides + setup commands"
        />
      </div>

      <Tabs key={initialTab} defaultValue={initialTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-2 gap-1 sm:inline-flex sm:w-auto">
          <TabsTrigger value="seo">
            <Search /> SEO Audit
          </TabsTrigger>
          <TabsTrigger value="email">
            <Mail /> Email Outreach
          </TabsTrigger>
          <TabsTrigger value="media">
            <Sparkles /> AI & Media
          </TabsTrigger>
          <TabsTrigger value="repos">
            <Boxes /> Self-hosted repos
          </TabsTrigger>
        </TabsList>

        <TabsContent value="seo" className="mt-0">
          <SeoPanel demo={demo} creditCost={3} remaining={credits.remaining} recent={seoRuns} />
          <KeywordTools />
        </TabsContent>

        <TabsContent value="email" className="mt-0">
          <EmailPanel
            demo={demo}
            role={role}
            planName={planName}
            emailLimit={emailLimit}
            emailUsage={emailUsage}
            account={account}
            encryptionReady={encryptionReady}
            outreach={outreach}
          />
        </TabsContent>

        <TabsContent value="media" className="mt-0 space-y-4">
          <Card className="border-violet-400/15 bg-violet-500/[0.04]">
            <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-muted-foreground">
                <p className="font-medium text-foreground">AI images/video, voice and screen recordings need a GPU or desktop app.</p>
                <p className="mt-0.5">
                  ComfyUI, VoiceStudio and Cap are separate applications. Start them locally, then link
                  them here — the setup commands below are ready to copy.
                </p>
              </div>
              <Badge variant="violet">External runtime</Badge>
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#5f5fd0]" /> Native AI that already works
                </CardTitle>
                <CardDescription>AI features in the rest of the dashboard.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  { label: "AI chatbots with RAG documents", href: "/dashboard/chatbots" },
                  { label: "AI workflow nodes", href: "/dashboard/workflows" },
                  { label: "AI agents with task history", href: "/dashboard/agents" },
                  { label: "AI lead scoring in CRM", href: "/dashboard/crm" },
                ].map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#fbfbfc] px-3 py-2 text-xs text-muted-foreground transition-colors hover:border-white/[0.12] hover:text-[#1f2a47]"
                  >
                    {item.label}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                ))}
                <p className="pt-1 text-[11px] text-muted-foreground">
                  Needs a free GROQ_API_KEY or GEMINI_API_KEY in the environment. Without one, AI actions
                  say so and are never charged.
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>How to add GPU media tools</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-[11px] leading-relaxed text-muted-foreground">
                <p><span className="text-foreground/80">1.</span> Copy the setup commands from a repo card.</p>
                <p><span className="text-foreground/80">2.</span> Run it on a machine with a GPU (or a GPU VPS).</p>
                <p><span className="text-foreground/80">3.</span> Note the local URL/port shown by the app.</p>
                <p><span className="text-foreground/80">4.</span> Use that URL in AI Automation HTTP workflow nodes or paste generated assets into campaigns.</p>
                <div className="rounded-lg border border-amber-400/20 bg-amber-500/[0.06] p-2.5 text-amber-800">
                  Heavy repos are not bundled into this Next.js app. Running them separately is what makes them reliable.
                </div>
              </CardContent>
            </Card>
          </div>
          <RepoGrid />
        </TabsContent>

        <TabsContent value="repos" className="mt-0">
          <RepoGrid />
        </TabsContent>
      </Tabs>

      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="text-xs font-medium">Real sender identity</p>
              <p className="text-[11px] text-muted-foreground">Gmail SMTP or Brevo — your address, your domain.</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="text-xs font-medium">Limits enforced server-side</p>
              <p className="text-[11px] text-muted-foreground">Plan email caps and credits are checked before work runs.</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div>
              <p className="text-xs font-medium">No fake success</p>
              <p className="text-[11px] text-muted-foreground">Unconfigured providers return honest errors and charge nothing.</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <PricingStrip planId={planId} />
    </div>
  );
}
