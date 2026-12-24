"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BrainCircuit,
  Check,
  CreditCard,
  Inbox,
  KeyRound,
  Loader2,
  Mail,
  MessageSquare,
  Phone,
  Plug,
  Search,
  ShieldCheck,
  Sparkles,
  Table2,
  Unplug,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/dashboard/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { deleteDemoItem, DEMO_STORAGE_KEYS, loadDemoCollection, saveDemoItem } from "@/lib/demo-store";
import { INTEGRATION_CATALOG, INTEGRATION_LIST, type IntegrationMeta } from "@/lib/integrations";
import { cn, relativeTime } from "@/lib/utils";
import type { Integration, IntegrationProvider } from "@/lib/types";

const providerIcons: Record<IntegrationProvider, typeof BrainCircuit> = {
  openai: BrainCircuit,
  brevo: Mail,
  google_sheets: Table2,
  gmail: Inbox,
  slack: MessageSquare,
  stripe: CreditCard,
  whatsapp: Phone,
};

const providerTones: Record<IntegrationProvider, string> = {
  openai: "from-emerald-500/25 to-emerald-500/5 text-emerald-600 border-emerald-200",
  brevo: "from-sky-500/25 to-sky-500/5 text-sky-300 border-sky-400/20",
  google_sheets: "from-green-500/25 to-green-500/5 text-green-300 border-green-400/20",
  gmail: "from-red-500/25 to-red-500/5 text-red-300 border-red-400/20",
  slack: "from-fuchsia-500/25 to-fuchsia-500/5 text-fuchsia-300 border-fuchsia-400/20",
  stripe: "from-indigo-500/25 to-indigo-500/5 text-[#187adc] border-[#3f7bf7]/20",
  whatsapp: "from-emerald-500/25 to-emerald-500/5 text-emerald-600 border-emerald-200",
};

const categories: (IntegrationMeta["category"] | "All")[] = [
  "All",
  "AI",
  "Email",
  "Productivity",
  "Messaging",
  "Payments",
];

interface ApiError {
  error?: string;
  message?: string;
}

export function IntegrationsGrid({
  initialIntegrations,
  envReady,
  demo,
  role,
}: {
  initialIntegrations: Integration[];
  envReady: Record<IntegrationProvider, boolean>;
  demo: boolean;
  role: "owner" | "admin" | "member";
}) {
  const [integrations, setIntegrations] = useState(initialIntegrations);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<(typeof categories)[number]>("All");
  const [target, setTarget] = useState<IntegrationProvider | null>(null);
  const [accountLabel, setAccountLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [disconnectTarget, setDisconnectTarget] = useState<Integration | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  const canManage = role !== "member";

  // Demo edits live in localStorage so connected providers persist across pages.
  useEffect(() => {
    if (!demo) return;
    setIntegrations(loadDemoCollection(DEMO_STORAGE_KEYS.integrations, initialIntegrations));
  }, [demo, initialIntegrations]);

  const byProvider = useMemo(() => {
    const map = new Map<IntegrationProvider, Integration>();
    integrations.forEach((integration) => map.set(integration.provider, integration));
    return map;
  }, [integrations]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return INTEGRATION_LIST.filter((meta) => {
      if (category !== "All" && meta.category !== category) return false;
      if (!search) return true;
      return (
        meta.name.toLowerCase().includes(search) ||
        meta.description.toLowerCase().includes(search) ||
        meta.category.toLowerCase().includes(search)
      );
    });
  }, [category, query]);

  const connectedCount = integrations.filter((integration) => integration.status === "connected").length;
  const readyCount = INTEGRATION_LIST.filter((meta) => envReady[meta.provider]).length;

  const targetMeta = target ? INTEGRATION_CATALOG[target] : null;
  const targetIntegration = target ? byProvider.get(target) : null;

  function openConnect(provider: IntegrationProvider) {
    setTarget(provider);
    setAccountLabel(byProvider.get(provider)?.accountLabel ?? "");
  }

  async function updateIntegration(
    provider: IntegrationProvider,
    action: "connect" | "disconnect",
    label?: string,
  ) {
    const response = await fetch("/api/integrations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, action, accountLabel: label ?? null }),
    });

    const json: (ApiError & { integration?: Integration; demo?: boolean }) | null = await response
      .json()
      .catch(() => null);

    if (!response.ok || !json?.integration) {
      throw new Error(json?.message ?? "Could not update the integration.");
    }

    const updated = json.integration;
    setIntegrations((current) => {
      const next = current.filter((integration) => integration.provider !== provider);
      return [...next, updated];
    });

    if (demo) saveDemoItem(DEMO_STORAGE_KEYS.integrations, updated);
    return updated;
  }

  async function connect() {
    if (!target) return;
    setBusy(true);
    try {
      await updateIntegration(target, "connect", accountLabel.trim() || `${INTEGRATION_CATALOG[target].name} account`);
      toast.success(`${INTEGRATION_CATALOG[target].name} connection saved`);
      if (!envReady[target]) {
        toast.warning("Add the server credentials before this integration can run live.");
      }
      setTarget(null);
      setAccountLabel("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not connect");
    } finally {
      setBusy(false);
    }
  }

  async function disconnect() {
    if (!disconnectTarget) return;
    setDisconnecting(true);
    try {
      await updateIntegration(disconnectTarget.provider, "disconnect");
      toast.success(`${INTEGRATION_CATALOG[disconnectTarget.provider].name} disconnected`);
      setDisconnectTarget(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not disconnect");
    } finally {
      setDisconnecting(false);
    }
  }

  function resetLocalConnections() {
    INTEGRATION_LIST.forEach((meta) => deleteDemoItem(DEMO_STORAGE_KEYS.integrations, `int_${meta.provider}`));
    setIntegrations(initialIntegrations);
    toast.success("Demo connections reset to the seeded state");
  }

  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Integrations"
        description="Connect the tools your workflows already use. Server credentials stay in the environment — never in the browser."
        actions={
          demo ? (
            <Button variant="outline" size="sm" onClick={resetLocalConnections}>
              Reset demo connections
            </Button>
          ) : undefined
        }
      />

      {demo && (
        <div className="mb-4 flex flex-col gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.05] px-4 py-2.5 text-[11px] text-amber-700/80 sm:flex-row sm:items-center sm:justify-between">
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5" />
            Demo mode: connections are stored in this browser. Live credentials come from your environment file.
          </span>
          <span className="flex items-center gap-1.5 font-medium text-amber-700">
            <KeyRound className="h-3 w-3" /> {readyCount} of {INTEGRATION_LIST.length} server-ready
          </span>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Connected"
          value={`${connectedCount}`}
          icon={Plug}
          tone="emerald"
          trendLabel={`${INTEGRATION_LIST.length - connectedCount} providers available`}
          progress={(connectedCount / INTEGRATION_LIST.length) * 100}
        />
        <StatCard
          label="Server-ready"
          value={`${readyCount}`}
          icon={ShieldCheck}
          tone="indigo"
          trendLabel="Credentials detected in the environment"
        />
        <StatCard
          label="AI providers"
          value={`${INTEGRATION_LIST.filter((meta) => meta.category === "AI").length}`}
          icon={BrainCircuit}
          tone="violet"
          trendLabel="Powering nodes, chatbots and agents"
        />
        <StatCard
          label="OAuth providers"
          value={`${INTEGRATION_LIST.filter((meta) => meta.oauth).length}`}
          icon={KeyRound}
          tone="sky"
          trendLabel="Require a consent flow per workspace"
        />
      </div>

      <div className="mt-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {categories.map((item) => (
            <button
              key={item}
              onClick={() => setCategory(item)}
              className={cn(
                "rounded-full border px-3 py-1.5 text-[11px] font-medium transition-colors",
                category === item
                  ? "border-[#3f7bf7]/30 bg-[#3f7bf7]/[0.1] text-[#187adc]"
                  : "border-black/[0.08] bg-[#f9fafb] text-muted-foreground hover:border-black/[0.12] hover:text-[#1f2a47]",
              )}
            >
              {item}
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-72">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search integrations…"
            className="h-9 pl-9"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="mt-4 px-6 py-14 text-center">
          <p className="text-sm font-medium">No integrations match “{query}”.</p>
          <p className="mt-1 text-xs text-muted-foreground">Try another category or clear the search.</p>
        </Card>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((meta) => {
            const integration = byProvider.get(meta.provider);
            const connected = integration?.status === "connected";
            const Icon = providerIcons[meta.provider];
            const ready = envReady[meta.provider];
            return (
              <Card
                key={meta.provider}
                className={cn(
                  "relative flex flex-col overflow-hidden p-4 transition-colors",
                  connected ? "border-emerald-200 bg-emerald-500/[0.035]" : "hover:border-white/[0.14]",
                )}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "grid h-10 w-10 shrink-0 place-items-center rounded-xl border bg-gradient-to-br",
                      providerTones[meta.provider],
                    )}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{meta.name}</p>
                      <Badge variant={connected ? "success" : "outline"} className="shrink-0 text-[9px]">
                        {connected ? (
                          <>
                            <Check className="h-2.5 w-2.5" /> Connected
                          </>
                        ) : (
                          "Available"
                        )}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">{meta.category}</p>
                  </div>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{meta.description}</p>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge
                    variant={ready ? "success" : "warning"}
                    className="gap-1 text-[9px]"
                    title={ready ? "All required environment keys are present" : `Set ${meta.envKeys.join(", ")}`}
                  >
                    {ready ? <ShieldCheck className="h-2.5 w-2.5" /> : <AlertTriangle className="h-2.5 w-2.5" />}
                    {ready ? "Server ready" : "Needs server key"}
                  </Badge>
                  {meta.oauth ? (
                    <Badge variant="secondary" className="text-[9px]">
                      OAuth
                    </Badge>
                  ) : null}
                </div>

                <div className="mt-3 rounded-lg border border-black/[0.06] bg-white/70 px-2.5 py-2">
                  <p className="text-[10px] leading-relaxed text-muted-foreground">{meta.note}</p>
                  <p className="mt-1.5 font-mono text-[9px] text-muted-foreground/70">
                    {meta.envKeys.join(" · ")}
                  </p>
                </div>

                {connected && integration ? (
                  <p className="mt-2.5 truncate text-[10px] text-muted-foreground">
                    {integration.accountLabel || "Connected"}
                    {integration.connectedAt ? ` · ${relativeTime(integration.connectedAt)}` : ""}
                  </p>
                ) : (
                  <p className="mt-2.5 text-[10px] text-muted-foreground">Not connected yet.</p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 pt-3">
                  <a
                    href={meta.docsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[10px] text-muted-foreground transition-colors hover:text-[#187adc]"
                  >
                    Docs <ArrowUpRight className="h-2.5 w-2.5" />
                  </a>
                  <div className="flex items-center gap-1.5">
                    {connected ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-[10px]"
                          onClick={() => openConnect(meta.provider)}
                          disabled={!canManage}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 gap-1 px-2 text-[10px]"
                          onClick={() => setDisconnectTarget(integration ?? null)}
                          disabled={!canManage}
                        >
                          <Unplug className="h-3 w-3" /> Disconnect
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        className="h-7 px-2.5 text-[10px]"
                        onClick={() => openConnect(meta.provider)}
                        disabled={!canManage}
                      >
                        <Plug className="h-3 w-3" /> Connect
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {!canManage && (
        <p className="mt-4 text-[11px] text-muted-foreground">
          You&apos;re a member on this workspace. Owners and admins manage integrations.
        </p>
      )}

      {/* Connect dialog */}
      <Dialog
        open={target !== null}
        onOpenChange={(open) => {
          if (!open) {
            setTarget(null);
            setAccountLabel("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Connect {targetMeta?.name}</DialogTitle>
            <DialogDescription>
              Record which account this workspace should use. Server credentials are validated by the environment,
              never pasted into the browser.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="account-label">Account label</Label>
              <Input
                id="account-label"
                value={accountLabel}
                onChange={(event) => setAccountLabel(event.target.value)}
                placeholder={targetIntegration?.accountLabel ?? "e.g. growth@company.com"}
                maxLength={160}
              />
            </div>

            <div
              className={cn(
                "rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed",
                target && envReady[target]
                  ? "border-emerald-200 bg-emerald-500/[0.06] text-emerald-200/90"
                  : "border-amber-400/20 bg-amber-500/[0.06] text-amber-800",
              )}
            >
              {target && envReady[target] ? (
                <span className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  Server credentials detected. Connected workflows can call this provider.
                </span>
              ) : (
                <span className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    Add <span className="font-mono text-[10px]">{targetMeta?.envKeys.join(", ")}</span> to your
                    environment before live calls will work. The connection intent is still saved.
                  </span>
                </span>
              )}
            </div>

            {targetMeta?.oauth ? (
              <p className="text-[10px] leading-relaxed text-muted-foreground">
                {targetMeta.name} uses OAuth. This stores the workspace intent; complete the provider consent flow to
                issue a refresh token.
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setTarget(null)} disabled={busy}>
              Cancel
            </Button>
            <Button onClick={connect} disabled={busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plug className="h-3.5 w-3.5" />}
              Save connection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Disconnect dialog */}
      <Dialog open={disconnectTarget !== null} onOpenChange={(open) => !open && setDisconnectTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Disconnect {disconnectTarget ? INTEGRATION_CATALOG[disconnectTarget.provider].name : ""}?</DialogTitle>
            <DialogDescription>
              Workflows that use this provider will fail their live step until you reconnect. No credit is charged for
              a step that cannot run.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDisconnectTarget(null)} disabled={disconnecting}>
              Keep connected
            </Button>
            <Button variant="destructive" onClick={disconnect} disabled={disconnecting}>
              {disconnecting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Unplug className="h-3.5 w-3.5" />}
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
