"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowUpRight,
  CalendarClock,
  Check,
  Copy,
  Eye,
  Loader2,
  Mail,
  MailOpen,
  MoreHorizontal,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  Wand2,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/dashboard/empty-state";
import { deleteDemoItem, DEMO_STORAGE_KEYS, loadDemoCollection, saveDemoItem } from "@/lib/demo-store";
import { cn, formatCompact, formatDate, formatNumber, percent, relativeTime } from "@/lib/utils";
import type { Campaign, EmailList } from "@/lib/types";

const STATUS_VARIANT: Record<Campaign["status"], "success" | "warning" | "secondary" | "violet"> = {
  sent: "success",
  scheduled: "violet",
  sending: "warning",
  paused: "warning",
  draft: "secondary",
};

type ComposerState = {
  name: string;
  subject: string;
  type: Campaign["type"];
  audience: string;
  templateHtml: string;
  sendAt: string;
  sequence: { id: string; subject: string; delayDays: number; body: string }[];
};

const TEMPLATES: { name: string; description: string; subject: string; html: string }[] = [
  {
    name: "Product update",
    description: "Announce a new feature with a clear primary CTA.",
    subject: "New in AI Automation: {{feature}}",
    html: `<h1>Something new just landed</h1><p>Hi {{first_name}},</p><p>We shipped <strong>{{feature}}</strong> — and it is already saving teams hours every week.</p><h2>Why teams love it</h2><ul><li>Set it up in under five minutes</li><li>Works with your existing tools</li><li>Every AI action is metered and auditable</li></ul><p><a href="{{app_url}}/dashboard">See it in your workspace →</a></p><p>Happy automating,<br/>The AI Automation team</p>`,
  },
  {
    name: "Trial activation",
    description: "Turn a signup into a first successful workflow.",
    subject: "Your first workflow in 4 minutes",
    html: `<h1>Your first workflow in 4 minutes</h1><p>Hi {{first_name}},</p><p>You do not need a big migration to see value. Pick a template, connect one tool, and press run.</p><ol><li>Open the template gallery</li><li>Choose a workflow that matches your team</li><li>Press run and watch every step execute</li></ol><p><a href="{{app_url}}/dashboard/workflows?new=1">Build my first workflow →</a></p>`,
  },
  {
    name: "Win-back",
    description: "Re-engage inactive customers with a reason to return.",
    subject: "We saved your workflows",
    html: `<h1>Your workflows are still here</h1><p>Hi {{first_name}},</p><p>Your workspace has been quiet for a while, but everything you built is right where you left it.</p><p>Reactivate this week and we will add <strong>500 bonus credits</strong> to your balance.</p><p><a href="{{app_url}}/dashboard/billing">Reactivate my workspace →</a></p>`,
  },
  {
    name: "Plain HTML",
    description: "Start with a minimal, editable layout.",
    subject: "A quick note from {{company}}",
    html: `<h1>Hi {{first_name}},</h1><p>Write your message here.</p><p><a href="{{app_url}}">Open AI Automation →</a></p><p>— The team</p>`,
  },
];

const EMPTY_COMPOSER: ComposerState = {
  name: "",
  subject: "",
  type: "broadcast",
  audience: "All contacts",
  templateHtml: TEMPLATES[0].html,
  sendAt: "",
  sequence: [],
};

function audienceLabel(name: string) {
  return name || "All contacts";
}

export function EmailCampaigns({
  initialCampaigns,
  emailLists,
  demo,
  planName,
  emailLimit,
  sentThisMonth,
  openNew,
}: {
  initialCampaigns: Campaign[];
  emailLists: EmailList[];
  demo: boolean;
  planName: string;
  emailLimit: number | null;
  sentThisMonth: number;
  openNew: boolean;
}) {
  const router = useRouter();
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [tab, setTab] = useState("campaigns");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | Campaign["status"]>("all");
  const [composerOpen, setComposerOpen] = useState(openNew);
  const [editing, setEditing] = useState<Campaign | null>(null);
  const [composer, setComposer] = useState<ComposerState>(EMPTY_COMPOSER);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<Campaign | null>(null);
  const [sendTarget, setSendTarget] = useState<Campaign | null>(null);
  const [sendLater, setSendLater] = useState(false);
  const [sendAt, setSendAt] = useState("");
  const [sending, setSending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Campaign | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [limitWarning, setLimitWarning] = useState<string | null>(null);

  useEffect(() => {
    if (demo) setCampaigns(loadDemoCollection(DEMO_STORAGE_KEYS.campaigns, initialCampaigns));
  }, [demo, initialCampaigns]);

  useEffect(() => {
    if (openNew) openComposer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openNew]);

  const audienceCount = useMemo(() => {
    const map = new Map<string, number>();
    emailLists.forEach((list) => map.set(list.name.toLowerCase(), list.contactCount));
    return (audience: string) => map.get(audience.toLowerCase()) ?? (audience.toLowerCase() === "all contacts" ? 642 : 0);
  }, [emailLists]);

  const totals = useMemo(() => {
    const sent = campaigns.filter((campaign) => campaign.status === "sent");
    const recipients = sent.reduce((sum, campaign) => sum + campaign.recipients, 0);
    const opens = sent.reduce((sum, campaign) => sum + campaign.opens, 0);
    const clicks = sent.reduce((sum, campaign) => sum + campaign.clicks, 0);
    return {
      sent: sent.length,
      recipients,
      openRate: recipients ? (opens / recipients) * 100 : 0,
      clickRate: recipients ? (clicks / recipients) * 100 : 0,
      scheduled: campaigns.filter((campaign) => campaign.status === "scheduled").length,
    };
  }, [campaigns]);

  const counts = useMemo(() => {
    const base: Record<"all" | Campaign["status"], number> = {
      all: campaigns.length,
      draft: 0,
      scheduled: 0,
      sending: 0,
      sent: 0,
      paused: 0,
    };
    campaigns.forEach((campaign) => {
      base[campaign.status] += 1;
    });
    return base;
  }, [campaigns]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return campaigns.filter((campaign) => {
      if (statusFilter !== "all" && campaign.status !== statusFilter) return false;
      if (!search) return true;
      return (
        campaign.name.toLowerCase().includes(search) ||
        campaign.subject.toLowerCase().includes(search) ||
        campaign.audience.toLowerCase().includes(search)
      );
    });
  }, [campaigns, query, statusFilter]);

  function openComposer(campaign?: Campaign, template?: (typeof TEMPLATES)[number]) {
    setEditing(campaign ?? null);
    if (campaign) {
      setComposer({
        name: campaign.name,
        subject: campaign.subject,
        type: campaign.type,
        audience: campaign.audience,
        templateHtml: campaign.templateHtml,
        sendAt: campaign.sendAt ? campaign.sendAt.slice(0, 16) : "",
        sequence: campaign.sequence,
      });
    } else {
      setComposer({
        ...EMPTY_COMPOSER,
        templateHtml: template?.html ?? TEMPLATES[0].html,
        subject: template?.subject ?? "",
      });
    }
    setComposerOpen(true);
    setTab("campaigns");
  }

  function closeComposer(open: boolean) {
    setComposerOpen(open);
    if (!open) {
      setEditing(null);
      if (openNew) router.replace("/dashboard/email");
    }
  }

  function updateComposer<K extends keyof ComposerState>(key: K, value: ComposerState[K]) {
    setComposer((current) => ({ ...current, [key]: value }));
  }

  async function saveCampaign() {
    if (!composer.name.trim()) {
      toast.error("Give the campaign a name first");
      return;
    }
    if (!composer.subject.trim()) {
      toast.error("Add a subject line");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: composer.name.trim(),
        subject: composer.subject.trim(),
        type: composer.type,
        audience: composer.audience,
        templateHtml: composer.templateHtml,
        sequence: composer.type === "sequence" ? composer.sequence : [],
        sendAt: composer.sendAt ? new Date(composer.sendAt).toISOString() : null,
      };

      const response = await fetch(editing ? `/api/campaigns/${editing.id}` : "/api/campaigns", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not save the campaign");

      const saved = json.campaign as Campaign;
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.campaigns, saved);
      setCampaigns((current) =>
        editing ? current.map((item) => (item.id === saved.id ? saved : item)) : [saved, ...current],
      );
      closeComposer(false);
      toast.success(editing ? "Campaign updated" : "Campaign created", {
        description: "Preview it, then send now or schedule a delivery.",
      });
    } catch (error) {
      toast.error("Save failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setSaving(false);
    }
  }

  function openSend(campaign: Campaign) {
    setSendTarget(campaign);
    setSendLater(false);
    setSendAt(campaign.sendAt ? campaign.sendAt.slice(0, 16) : "");
  }

  async function sendCampaign() {
    if (!sendTarget) return;
    if (sendLater && !sendAt) {
      toast.error("Pick a date and time for the scheduled send");
      return;
    }

    const recipients = sendTarget.recipients || audienceCount(sendTarget.audience);
    if (emailLimit !== null && sentThisMonth + recipients > emailLimit) {
      setLimitWarning(
        `This send needs ${formatNumber(recipients)} emails but your ${planName} plan has only ${formatNumber(
          Math.max(0, emailLimit - sentThisMonth),
        )} left this month. Nothing was sent.`,
      );
      setSendTarget(null);
      return;
    }

    setSending(true);
    try {
      const response = await fetch(`/api/campaigns/${sendTarget.id}/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sendAt: sendLater ? new Date(sendAt).toISOString() : null,
          campaign: {
            id: sendTarget.id,
            name: sendTarget.name,
            audience: sendTarget.audience,
            recipients: sendTarget.recipients,
          },
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        if (json.error === "email_limit") {
          setLimitWarning(json.message);
          setSendTarget(null);
          return;
        }
        throw new Error(json.message ?? json.error ?? "Could not send the campaign");
      }

      const updated: Campaign = {
        ...sendTarget,
        status: json.result?.status ?? (sendLater ? "scheduled" : "sent"),
        recipients: json.result?.recipients ?? recipients,
        sendAt: json.result?.scheduled ? new Date(sendAt).toISOString() : new Date().toISOString(),
      };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.campaigns, updated);
      setCampaigns((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setSendTarget(null);
      toast.success(json.result?.scheduled ? "Campaign scheduled" : "Campaign sent", {
        description: json.result?.message,
      });
      if (demo) {
        toast.info("Demo send simulated", {
          description: "No email left AI Automation. Connect a database and a sender account for live delivery.",
        });
      }
    } catch (error) {
      toast.error("Send failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setSending(false);
    }
  }

  async function stopFollowUps(campaign: Campaign) {
    setBusyId(campaign.id);
    try {
      const response = await fetch(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sequence: [] }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not update the campaign");
      const updated = { ...campaign, sequence: [] };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.campaigns, updated);
      setCampaigns((current) => current.map((item) => (item.id === campaign.id ? updated : item)));
      toast.success("Follow-up emails stopped");
    } catch (error) {
      toast.error("Update failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function togglePause(campaign: Campaign) {
    const status: Campaign["status"] = campaign.status === "paused" ? "draft" : "paused";
    setBusyId(campaign.id);
    try {
      const response = await fetch(`/api/campaigns/${campaign.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not update the campaign");
      const updated = { ...campaign, status };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.campaigns, updated);
      setCampaigns((current) => current.map((item) => (item.id === campaign.id ? updated : item)));
      toast.success(status === "paused" ? "Campaign paused" : "Campaign moved to draft");
    } catch (error) {
      toast.error("Update failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function duplicateCampaign(campaign: Campaign) {
    setBusyId(campaign.id);
    try {
      const response = await fetch("/api/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${campaign.name} copy`,
          subject: campaign.subject,
          type: campaign.type,
          audience: campaign.audience,
          templateHtml: campaign.templateHtml,
          sequence: campaign.sequence,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not duplicate the campaign");
      const copy = json.campaign as Campaign;
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.campaigns, copy);
      setCampaigns((current) => [copy, ...current]);
      toast.success("Campaign duplicated");
    } catch (error) {
      toast.error("Duplicate failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteCampaign() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/campaigns/${deleteTarget.id}`, { method: "DELETE" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not delete the campaign");
      if (demo) deleteDemoItem(DEMO_STORAGE_KEYS.campaigns, deleteTarget.id);
      setCampaigns((current) => current.filter((item) => item.id !== deleteTarget.id));
      setDeleteTarget(null);
      toast.success("Campaign deleted");
    } catch (error) {
      toast.error("Delete failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setDeleting(false);
    }
  }

  const usagePct = emailLimit === null ? 18 : percent(sentThisMonth, emailLimit);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Email Campaigns"
        description="Send broadcasts, build follow-up sequences and keep a delivery log. Delivery is metered against your plan allowance."
        actions={
          <Button size="sm" onClick={() => openComposer()}>
            <Plus className="h-3.5 w-3.5" /> New campaign
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-fuchsia-400/20 bg-fuchsia-500/10 text-fuchsia-300">
            <Send className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Campaigns sent</p>
            <p className="text-lg font-semibold">{totals.sent}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
            <Users className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Emails delivered</p>
            <p className="text-lg font-semibold">{formatCompact(totals.recipients)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
            <MailOpen className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Avg. open rate</p>
            <p className="text-lg font-semibold">{totals.openRate ? `${totals.openRate.toFixed(1)}%` : "—"}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]">
            <CalendarClock className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Scheduled</p>
            <p className="text-lg font-semibold">{totals.scheduled}</p>
          </div>
        </Card>
      </div>

      {limitWarning && (
        <div className="flex flex-col gap-2 rounded-xl border border-red-400/20 bg-red-500/[0.06] px-4 py-3 text-xs text-red-200 sm:flex-row sm:items-center sm:justify-between">
          <span>{limitWarning}</span>
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link href="/dashboard/billing">View plans</Link>
          </Button>
        </div>
      )}

      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-medium">Monthly email allowance</span>
            <span className="text-muted-foreground">
              {formatNumber(sentThisMonth)} / {emailLimit === null ? "Unlimited" : formatNumber(emailLimit)}
            </span>
          </div>
          <Progress value={usagePct} className="mt-2 h-1.5" />
          <p className="mt-1.5 text-[10px] text-muted-foreground">
            {planName} plan · sends stop before you exceed the allowance. Campaign sends never consume AI credits.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="shrink-0">
          <Link href="/dashboard/crm">
            Manage contacts <ArrowUpRight className="h-3 w-3" />
          </Link>
        </Button>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="campaigns">
            <Mail /> Campaigns
          </TabsTrigger>
          <TabsTrigger value="audience">
            <Users /> Audience
          </TabsTrigger>
          <TabsTrigger value="templates">
            <Wand2 /> Templates
          </TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns" className="space-y-3">
          <div className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-2.5 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search campaigns, subjects or audiences…"
                className="h-9 border-0 bg-transparent pl-8 text-xs focus-visible:ring-0"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {(["all", "draft", "scheduled", "sent", "paused"] as const).map((status) => (
                <button
                  key={status}
                  onClick={() => setStatusFilter(status)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium capitalize transition-colors",
                    statusFilter === status
                      ? "bg-black/[0.06] text-foreground"
                      : "text-muted-foreground hover:bg-[#f7f8fa] hover:text-[#1f2a47]",
                  )}
                >
                  {status}
                  <span className="rounded-full bg-black/[0.04] px-1.5 py-0.5 text-[9px]">{counts[status]}</span>
                </button>
              ))}
            </div>
          </div>

          {demo && (
            <p className="text-[10px] text-muted-foreground">
              Demo mode: campaigns are stored in this browser and sends are simulated. Connect MySQL and a sender account to
              deliver live email.
            </p>
          )}

          {filtered.length === 0 ? (
            <EmptyState
              icon={Mail}
              title={query ? "No matching campaigns" : "No campaigns yet"}
              description={
                query
                  ? "Try a different search or status filter."
                  : "Create a broadcast or a multi-step sequence, then preview and send it."
              }
              action={query ? undefined : "Create a campaign"}
              href={query ? undefined : "/dashboard/email?new=1"}
            />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Campaign</TableHead>
                    <TableHead className="hidden md:table-cell">Audience</TableHead>
                    <TableHead className="hidden lg:table-cell">Status</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Sent</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Open</TableHead>
                    <TableHead className="hidden text-right lg:table-cell">Click</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((campaign) => {
                    const recipients = campaign.recipients || audienceCount(campaign.audience);
                    // Only the demo estimates these; live sends show what was recorded.
                    const opens = campaign.opens || (demo && campaign.status === "sent" ? Math.round(recipients * 0.58) : 0);
                    const clicks = campaign.clicks || (demo && campaign.status === "sent" ? Math.round(recipients * 0.13) : 0);
                    const openRate = recipients ? (opens / recipients) * 100 : 0;
                    const clickRate = recipients ? (clicks / recipients) * 100 : 0;
                    return (
                      <TableRow key={campaign.id}>
                        <TableCell>
                          <button onClick={() => setPreview(campaign)} className="group max-w-[320px] text-left">
                            <span className="block truncate text-xs font-medium group-hover:text-[#187adc]">
                              {campaign.name}
                            </span>
                            <span className="mt-0.5 block truncate text-[10px] text-muted-foreground">
                              {campaign.subject}
                            </span>
                            <span className="mt-1 flex items-center gap-1.5 text-[9px] text-muted-foreground/70">
                              {campaign.type === "sequence" ? "Sequence" : "Broadcast"}
                              {campaign.sendAt ? ` · ${formatDate(campaign.sendAt)}` : ""}
                            </span>
                          </button>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <span className="text-[11px]">{audienceLabel(campaign.audience)}</span>
                          <span className="block text-[9px] text-muted-foreground">{formatNumber(recipients)} contacts</span>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <Badge variant={STATUS_VARIANT[campaign.status]} className="capitalize">
                            {campaign.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden text-right text-[11px] sm:table-cell">
                          {campaign.status === "sent" ? formatCompact(recipients) : "—"}
                        </TableCell>
                        <TableCell className="hidden text-right lg:table-cell">
                          <span className="text-[11px]">{openRate ? `${openRate.toFixed(1)}%` : "—"}</span>
                          <span className="block text-[9px] text-muted-foreground">
                            {opens ? formatCompact(opens) : ""}
                          </span>
                        </TableCell>
                        <TableCell className="hidden text-right lg:table-cell">
                          <span className="text-[11px]">{clickRate ? `${clickRate.toFixed(1)}%` : "—"}</span>
                          <span className="block text-[9px] text-muted-foreground">
                            {clicks ? formatCompact(clicks) : ""}
                          </span>
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Campaign actions">
                                {busyId === campaign.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[190px]">
                              <DropdownMenuItem onClick={() => setPreview(campaign)}>
                                <Eye className="h-4 w-4" /> Preview email
                              </DropdownMenuItem>
                              {campaign.status !== "sent" && (
                                <DropdownMenuItem onClick={() => openComposer(campaign)}>
                                  <Sparkles className="h-4 w-4" /> Edit campaign
                                </DropdownMenuItem>
                              )}
                              {campaign.status !== "sent" && (
                                <DropdownMenuItem onClick={() => openSend(campaign)}>
                                  <Send className="h-4 w-4" /> Send / schedule
                                </DropdownMenuItem>
                              )}
                              {campaign.status !== "sent" && (
                                <DropdownMenuItem onClick={() => openComposer({ ...campaign, name: `${campaign.name} copy` })}>
                                  <Copy className="h-4 w-4" /> Duplicate
                                </DropdownMenuItem>
                              )}
                              {campaign.status === "paused" || campaign.status === "draft" ? (
                                <DropdownMenuItem onClick={() => togglePause(campaign)}>
                                  <Pause className="h-4 w-4" /> Pause
                                </DropdownMenuItem>
                              ) : campaign.status === "sending" ? (
                                <DropdownMenuItem onClick={() => togglePause(campaign)}>
                                  <Pause className="h-4 w-4" /> Pause sending
                                </DropdownMenuItem>
                              ) : campaign.status === "scheduled" ? (
                                <DropdownMenuItem onClick={() => openSend(campaign)}>
                                  <CalendarClock className="h-4 w-4" /> Reschedule
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem onClick={() => duplicateCampaign(campaign)}>
                                  <Copy className="h-4 w-4" /> Duplicate
                                </DropdownMenuItem>
                              )}
                              {campaign.status === "sent" && campaign.sequence.length > 1 && (
                                <DropdownMenuItem onClick={() => stopFollowUps(campaign)}>
                                  <Pause className="h-4 w-4" /> Stop follow-ups
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeleteTarget(campaign)}
                                className="text-red-300 focus:text-red-200"
                              >
                                <Trash2 className="h-4 w-4" /> Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="audience" className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {emailLists.map((list) => (
              <Card key={list.id} className="p-4">
                <div className="flex items-start justify-between gap-2">
                  <span className="grid h-8 w-8 place-items-center rounded-lg border border-sky-400/20 bg-sky-500/10 text-sky-300">
                    <Users className="h-3.5 w-3.5" />
                  </span>
                  <span className="text-[10px] text-muted-foreground">{formatCompact(list.contactCount)} contacts</span>
                </div>
                <p className="mt-3 text-xs font-semibold">{list.name}</p>
                <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{list.description}</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 w-full"
                  onClick={() => {
                    setComposer((current) => ({ ...current, audience: list.name }));
                    openComposer(undefined, undefined);
                    setComposer((current) => ({ ...current, audience: list.name }));
                  }}
                >
                  Send to this list
                </Button>
              </Card>
            ))}
          </div>
          <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs font-semibold">Need a new segment?</p>
              <p className="mt-1 text-[10px] text-muted-foreground">
                Contacts and deal stages sync from the CRM. Build a list by importing or creating contacts.
              </p>
            </div>
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard/crm">
                Open CRM <ArrowUpRight className="h-3 w-3" />
              </Link>
            </Button>
          </Card>
        </TabsContent>

        <TabsContent value="templates" className="space-y-3">
          <div className="grid gap-3 md:grid-cols-2">
            {TEMPLATES.map((template) => (
              <Card key={template.name} className="p-4">
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-fuchsia-400/20 bg-fuchsia-500/10 text-fuchsia-300">
                    <Mail className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold">{template.name}</p>
                    <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{template.description}</p>
                    <p className="mt-2 truncate text-[10px] text-[#187adc]">{template.subject}</p>
                  </div>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Button size="sm" onClick={() => openComposer(undefined, template)}>
                    Use template
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setPreview({ ...EMPTY_COMPOSER, id: "template", name: template.name, subject: template.subject, templateHtml: template.html, createdAt: new Date().toISOString(), recipients: 0, opens: 0, clicks: 0, sequence: [], sendAt: null, status: "draft" } as Campaign)}>
                    <Eye className="h-3.5 w-3.5" /> Preview
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </TabsContent>
      </Tabs>

      {/* Composer */}
      <Dialog open={composerOpen} onOpenChange={closeComposer}>
        <DialogContent className="max-h-[92vh] max-w-4xl overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit campaign" : "Create a campaign"}</DialogTitle>
            <DialogDescription>
              Compose the email, choose an audience and either send now or schedule it. Delivery is checked against your
              monthly allowance first.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 lg:grid-cols-[1.05fr_.95fr]">
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-name">
                  Campaign name
                </label>
                <Input
                  id="campaign-name"
                  value={composer.name}
                  onChange={(event) => updateComposer("name", event.target.value)}
                  placeholder="April product update"
                  autoFocus
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-subject">
                  Subject line
                </label>
                <Input
                  id="campaign-subject"
                  value={composer.subject}
                  onChange={(event) => updateComposer("subject", event.target.value)}
                  placeholder="What should land in their inbox?"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-type">
                    Type
                  </label>
                  <select
                    id="campaign-type"
                    value={composer.type}
                    onChange={(event) => {
                      const type = event.target.value as Campaign["type"];
                      updateComposer("type", type);
                      if (type === "sequence" && composer.sequence.length === 0) {
                        updateComposer("sequence", [
                          { id: "s1", subject: composer.subject || "First email", delayDays: 0, body: composer.templateHtml },
                          { id: "s2", subject: "Following up", delayDays: 2, body: "<p>A quick follow-up.</p>" },
                        ]);
                      }
                    }}
                    className="h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="broadcast">Broadcast</option>
                    <option value="sequence">Sequence</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-audience">
                    Audience
                  </label>
                  <select
                    id="campaign-audience"
                    value={composer.audience}
                    onChange={(event) => updateComposer("audience", event.target.value)}
                    className="h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="All contacts">All contacts ({formatNumber(audienceCount("All contacts"))})</option>
                    {emailLists.map((list) => (
                      <option key={list.id} value={list.name}>
                        {list.name} ({formatNumber(list.contactCount)})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-muted-foreground" htmlFor="campaign-html">
                    Email HTML
                  </label>
                  <span className="text-[9px] text-muted-foreground">Inline styles recommended for email clients</span>
                </div>
                <Textarea
                  id="campaign-html"
                  value={composer.templateHtml}
                  onChange={(event) => updateComposer("templateHtml", event.target.value)}
                  rows={10}
                  className="font-mono text-[11px]"
                />
              </div>

              <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
                <div>
                  <p className="text-xs font-medium">Schedule for later</p>
                  <p className="text-[10px] text-muted-foreground">Queued campaigns are delivered by the cron endpoint.</p>
                </div>
                <Switch checked={Boolean(composer.sendAt)} onCheckedChange={(checked) => updateComposer("sendAt", checked ? new Date(Date.now() + 3_600_000).toISOString().slice(0, 16) : "")} />
              </div>
              {composer.sendAt && (
                <Input
                  type="datetime-local"
                  value={composer.sendAt}
                  onChange={(event) => updateComposer("sendAt", event.target.value)}
                  className="text-xs"
                />
              )}

              {composer.type === "sequence" && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-medium text-muted-foreground">Sequence steps</p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        updateComposer("sequence", [
                          ...composer.sequence,
                          {
                            id: `s${composer.sequence.length + 1}`,
                            subject: "Next step",
                            delayDays: 2,
                            body: "<p>Write the next email.</p>",
                          },
                        ])
                      }
                    >
                      <Plus className="h-3 w-3" /> Add step
                    </Button>
                  </div>
                  <p className="text-[10px] leading-relaxed text-muted-foreground">
                    Step 1 is the email above. Each later step is sent the given number of days after the one before,
                    while the scheduler calls /api/cron/campaigns.
                  </p>
                  {composer.sequence.map((step, index) => index === 0 ? null : (
                    <div key={step.id} className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
                      <div className="flex items-center gap-2">
                        <span className="grid h-5 w-5 place-items-center rounded-full bg-[#3f7bf7]/[0.1] text-[9px] text-[#187adc]">
                          {index + 1}
                        </span>
                        <Input
                          value={step.subject}
                          onChange={(event) => {
                            const next = [...composer.sequence];
                            next[index] = { ...step, subject: event.target.value };
                            updateComposer("sequence", next);
                          }}
                          placeholder="Step subject"
                          className="h-8 text-xs"
                        />
                        <Input
                          type="number"
                          min={0}
                          value={step.delayDays}
                          onChange={(event) => {
                            const next = [...composer.sequence];
                            next[index] = { ...step, delayDays: Number(event.target.value) };
                            updateComposer("sequence", next);
                          }}
                          aria-label="Days after the previous email"
                          title="Days after the previous email"
                          className="h-8 w-20 text-xs"
                        />
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 shrink-0"
                          onClick={() => updateComposer("sequence", composer.sequence.filter((item) => item.id !== step.id))}
                          aria-label="Remove sequence step"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <Textarea
                        value={step.body}
                        onChange={(event) => {
                          const next = [...composer.sequence];
                          next[index] = { ...step, body: event.target.value };
                          updateComposer("sequence", next);
                        }}
                        rows={2}
                        className="mt-2 font-mono text-[10px]"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Live preview</p>
              <div className="overflow-hidden rounded-xl border border-black/[0.07] bg-white">
                <div className="border-b border-black/10 bg-slate-100 px-3 py-2 text-[10px] text-slate-500">
                  <span className="font-medium text-slate-700">Subject:</span> {composer.subject || "Your subject line"}
                </div>
                <iframe
                  title="Email preview"
                  srcDoc={`<div style="font-family:Inter,Arial,sans-serif;color:#0f172a;padding:24px;font-size:14px;line-height:1.65">${composer.templateHtml}</div>`}
                  className="h-[360px] w-full"
                  sandbox=""
                />
              </div>
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                Merge tags like <code className="text-[#187adc]">{"{{first_name}}"}</code> and{" "}
                <code className="text-[#187adc]">{"{{app_url}}"}</code> are replaced per recipient when a live sender runs.
              </p>
              <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 text-[10px] text-muted-foreground">
                <p className="flex items-center justify-between">
                  <span>Estimated recipients</span>
                  <span className="font-medium text-foreground">{formatNumber(audienceCount(composer.audience))}</span>
                </p>
                <p className="mt-1 flex items-center justify-between">
                  <span>AI credits used</span>
                  <span className="font-medium text-foreground">0</span>
                </p>
                <p className="mt-1 flex items-center justify-between">
                  <span>Email allowance left</span>
                  <span className="font-medium text-foreground">
                    {emailLimit === null ? "Unlimited" : formatNumber(Math.max(0, emailLimit - sentThisMonth))}
                  </span>
                </p>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => closeComposer(false)}>
              Cancel
            </Button>
            <Button variant="outline" onClick={() => saveCampaign()} disabled={saving}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
              Save draft
            </Button>
            <Button
              onClick={() => {
                if (editing) {
                  closeComposer(false);
                  openSend(editing);
                } else {
                  toast.info("Save the campaign first", { description: "Then choose Send / schedule from the campaign row." });
                }
              }}
              disabled={saving}
            >
              <Send className="h-3.5 w-3.5" /> Save & send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Preview */}
      <Dialog open={Boolean(preview)} onOpenChange={(open) => (!open ? setPreview(null) : null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{preview?.name}</DialogTitle>
            <DialogDescription>{preview?.subject}</DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-xl border border-black/[0.08] bg-white">
            <iframe
              title="Campaign preview"
              srcDoc={`<div style="font-family:Inter,Arial,sans-serif;color:#0f172a;padding:28px;font-size:14px;line-height:1.65">${preview?.templateHtml ?? ""}</div>`}
              className="h-[420px] w-full"
              sandbox=""
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Close
            </Button>
            {preview && preview.status !== "sent" && (
              <Button
                onClick={() => {
                  const target = preview;
                  setPreview(null);
                  openSend(target);
                }}
              >
                <Send className="h-3.5 w-3.5" /> Send campaign
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Send / schedule */}
      <Dialog open={Boolean(sendTarget)} onOpenChange={(open) => (!open ? setSendTarget(null) : null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Send “{sendTarget?.name}”</DialogTitle>
            <DialogDescription>
              {formatNumber(sendTarget?.recipients || audienceCount(sendTarget?.audience ?? "All contacts"))} recipients in{" "}
              {sendTarget?.audience}. Your plan allowance is checked before anything is delivered.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <label className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
              <span>
                <span className="block text-xs font-medium">Schedule delivery</span>
                <span className="block text-[10px] text-muted-foreground">Send at a specific time instead of immediately.</span>
              </span>
              <Switch checked={sendLater} onCheckedChange={setSendLater} />
            </label>
            {sendLater && (
              <Input type="datetime-local" value={sendAt} onChange={(event) => setSendAt(event.target.value)} />
            )}
            {demo && (
              <div className="rounded-xl border border-amber-400/15 bg-amber-500/[0.05] p-3 text-[10px] leading-relaxed text-amber-700/80">
                <p className="font-medium text-amber-700">Demo delivery is simulated</p>
                <p className="mt-1">
                  The campaign status and recipients update locally, but no email is sent. Connect a sender account to deliver for real.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSendTarget(null)}>
              Cancel
            </Button>
            <Button onClick={sendCampaign} disabled={sending}>
              {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              {sendLater ? "Schedule campaign" : "Send now"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => (!open ? setDeleteTarget(null) : null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              The campaign and its template are removed. Delivery history stays in analytics. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={deleteCampaign}
              disabled={deleting}
              className="bg-red-500/90 text-white shadow-none hover:bg-red-500"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete campaign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
