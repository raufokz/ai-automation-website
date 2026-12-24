"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Gauge,
  Globe2,
  Loader2,
  Search,
  Sparkles,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { LocalTime } from "@/components/tools/local-time";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import type { SeoAuditResult, SeoCheck } from "@/lib/seo";
import type { ToolRunSummary } from "@/lib/tools";
import { cn } from "@/lib/utils";

interface SeoPanelProps {
  demo: boolean;
  creditCost: number;
  remaining: number | null;
  recent: ToolRunSummary[];
}

const statusIcon = {
  pass: CheckCircle2,
  warn: AlertTriangle,
  fail: XCircle,
} as const;

const statusClass = {
  pass: "text-emerald-400",
  warn: "text-amber-400",
  fail: "text-red-400",
} as const;

function scoreTone(score: number) {
  if (score >= 85) return { text: "text-emerald-600", stroke: "#34d399", label: "Great" };
  if (score >= 70) return { text: "text-amber-300", stroke: "#fbbf24", label: "Needs work" };
  return { text: "text-red-300", stroke: "#f87171", label: "Poor" };
}

function ScoreRing({ score, grade }: { score: number; grade: string }) {
  const tone = scoreTone(score);
  const circumference = 2 * Math.PI * 52;
  const dash = (score / 100) * circumference;

  return (
    <div className="relative grid h-36 w-36 place-items-center">
      <svg viewBox="0 0 120 120" className="h-36 w-36 -rotate-90">
        <circle cx="60" cy="60" r="52" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="10" />
        <circle
          cx="60"
          cy="60"
          r="52"
          fill="none"
          stroke={tone.stroke}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">
        <div>
          <p className={cn("text-4xl font-semibold tabular-nums", tone.text)}>{score}</p>
          <p className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
            {grade} · {tone.label}
          </p>
        </div>
      </div>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
      <p className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 truncate text-sm font-medium" title={String(value)}>
        {value}
      </p>
    </div>
  );
}

function CheckRow({ check }: { check: SeoCheck }) {
  const Icon = statusIcon[check.status];
  return (
    <div className="flex items-start gap-3 rounded-xl border border-black/[0.05] bg-[#fbfbfc] p-3">
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", statusClass[check.status])} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium">{check.label}</p>
          <span className="text-[10px] text-muted-foreground">weight {check.weight}</span>
        </div>
        <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">{check.detail}</p>
      </div>
    </div>
  );
}

export function SeoPanel({ demo, creditCost, remaining, recent }: SeoPanelProps) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [audit, setAudit] = useState<SeoAuditResult | null>(null);

  async function runAudit(event: React.FormEvent) {
    event.preventDefault();
    if (!url.trim() || loading) return;

    setLoading(true);
    try {
      const response = await fetch("/api/tools/seo/audit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      const data = await response.json();

      if (!response.ok) {
        toast.error(data.message ?? "The audit could not be completed.");
        return;
      }

      setAudit(data.audit as SeoAuditResult);
      toast.success(`Audit complete — score ${data.audit.score}/100`);
      router.refresh();
    } catch {
      toast.error("Network error — could not reach the audit service.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-5">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <Search className="h-4 w-4 text-[#187adc]" /> Real on-page audit
                </CardTitle>
                <CardDescription className="mt-1">
                  Fetches the live page server-side, then checks titles, headings, meta, links, speed and
                  indexability.
                </CardDescription>
              </div>
              <Badge variant="success">Live data</Badge>
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={runAudit} className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Globe2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  placeholder="https://your-site.com/pricing"
                  className="pl-9"
                  inputMode="url"
                  disabled={loading}
                />
              </div>
              <Button type="submit" disabled={loading || !url.trim()} className="sm:w-40">
                {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gauge className="h-4 w-4" />}
                {loading ? "Auditing…" : "Run audit"}
              </Button>
            </form>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Costs {creditCost} credits on success only.
              {remaining !== null ? ` ${remaining.toLocaleString("en-US")} credits left this month.` : " Unlimited credits on your plan."}
              {demo ? " Demo workspace — charges are simulated." : ""}
            </p>
          </CardContent>
        </Card>

        {audit ? (
          <>
            <Card>
              <CardContent className="p-5">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <ScoreRing score={audit.score} grade={audit.grade} />
                  <div className="min-w-0 flex-1 space-y-3">
                    <div>
                      <p className="text-xs uppercase tracking-wider text-muted-foreground">Audited page</p>
                      <a
                        href={audit.finalUrl}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="mt-1 flex items-center gap-1.5 truncate text-sm font-medium text-[#187adc] hover:text-[#187adc]"
                      >
                        <span className="truncate">{audit.finalUrl}</span>
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl border border-emerald-400/15 bg-emerald-500/[0.06] p-2">
                        <p className="text-lg font-semibold text-emerald-600">{audit.summary.pass}</p>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Passing</p>
                      </div>
                      <div className="rounded-xl border border-amber-400/15 bg-amber-500/[0.06] p-2">
                        <p className="text-lg font-semibold text-amber-300">{audit.summary.warn}</p>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Warnings</p>
                      </div>
                      <div className="rounded-xl border border-red-400/15 bg-red-500/[0.06] p-2">
                        <p className="text-lg font-semibold text-red-300">{audit.summary.fail}</p>
                        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Failing</p>
                      </div>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Page metrics</CardTitle>
                <CardDescription>Everything below was extracted from the fetched HTML.</CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <Metric label="Title" value={audit.metrics.title || "—"} />
                <Metric label="Title length" value={`${audit.metrics.titleLength} chars`} />
                <Metric label="Description" value={audit.metrics.description || "—"} />
                <Metric label="Description length" value={`${audit.metrics.descriptionLength} chars`} />
                <Metric label="H1 / H2" value={`${audit.metrics.h1Count} / ${audit.metrics.h2Count}`} />
                <Metric label="Images missing alt" value={`${audit.metrics.imagesMissingAlt} / ${audit.metrics.images}`} />
                <Metric label="Links in / out" value={`${audit.metrics.internalLinks} / ${audit.metrics.externalLinks}`} />
                <Metric label="Word count" value={audit.metrics.wordCount.toLocaleString("en-US")} />
                <Metric label="Response" value={`${audit.metrics.responseTimeMs} ms`} />
                <Metric label="HTTP status" value={audit.metrics.statusCode} />
                <Metric label="OG / Twitter" value={`${audit.metrics.ogTags} / ${audit.metrics.twitterTags}`} />
                <Metric label="JSON-LD blocks" value={audit.metrics.structuredDataBlocks} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Checks</CardTitle>
                <CardDescription>
                  Weighted scoring — critical issues like a missing title or noindex carry more weight.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {audit.checks.map((check) => (
                  <CheckRow key={check.id} check={check} />
                ))}
              </CardContent>
            </Card>

            {audit.recommendations.length ? (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-amber-300" /> What to fix first
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {audit.recommendations.slice(0, 6).map((recommendation) => (
                    <div key={recommendation} className="flex items-start gap-2 text-xs text-muted-foreground">
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-300" />
                      <span>{recommendation}</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            ) : null}
          </>
        ) : (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-2 p-10 text-center">
              <Gauge className="h-8 w-8 text-[#187adc]/70" />
              <p className="text-sm font-medium">Run your first audit</p>
              <p className="max-w-md text-xs text-muted-foreground">
                Paste any public page. The result includes a 0–100 score, every check with its weight, and
                a prioritised fix list. Private and internal hosts are blocked.
              </p>
            </CardContent>
          </Card>
        )}
      </div>

      <div className="space-y-5">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle>How scoring works</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>Pass = full weight</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              <span>Warning = half weight</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-red-400" />
              <span>Fail = zero weight</span>
            </div>
            <div className="pt-2">
              <Progress value={audit?.score ?? 0} className="h-1.5" />
              <p className="mt-1.5">
                {audit ? `${audit.score}/100 for ${new URL(audit.finalUrl).hostname}` : "Waiting for the first run."}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>Recent audits</CardTitle>
            <CardDescription>Stored per workspace, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-xs text-muted-foreground">No audits yet.</p>
            ) : (
              <div className="space-y-2">
                {recent.map((run) => {
                  const failed = run.status !== "success";
                  const score = Number(run.result?.score ?? 0);
                  const finalUrl = String(run.result?.finalUrl ?? "");
                  const error = String(run.result?.error ?? "");
                  return (
                    <div key={run.id} className="flex items-center gap-3 rounded-lg border border-black/[0.05] p-2.5">
                      <span
                        className={cn(
                          "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-semibold",
                          failed
                            ? "bg-red-500/10 text-red-300"
                            : score >= 80
                              ? "bg-emerald-50 text-emerald-600"
                              : score >= 60
                                ? "bg-amber-500/10 text-amber-300"
                                : "bg-red-500/10 text-red-300",
                        )}
                      >
                        {failed ? <XCircle className="h-4 w-4" /> : score}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-xs font-medium">{run.title}</p>
                        <p className="truncate text-[10px] text-muted-foreground">
                          {failed ? error || "Audit failed" : finalUrl || <LocalTime value={run.createdAt} />}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
