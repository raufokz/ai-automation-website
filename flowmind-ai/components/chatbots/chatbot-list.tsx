"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  Globe,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Send,
  Sparkles,
  Trash2,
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/dashboard/empty-state";
import { deleteDemoItem, DEMO_STORAGE_KEYS, loadDemoCollection, saveDemoItem } from "@/lib/demo-store";
import { copyToClipboard, cn, formatCompact, formatNumber, relativeTime } from "@/lib/utils";
import type { Chatbot } from "@/lib/types";

const PRESETS = [
  {
    id: "support",
    label: "Support Copilot",
    description: "Answers product and billing questions on the website 24/7.",
    personality: "Friendly, concise, solution-oriented",
    systemPrompt:
      "You are a support copilot. Answer product and billing questions using only the knowledge base. Be concise, friendly and never invent pricing or policy. If you don't know, offer to connect the visitor with a human.",
  },
  {
    id: "sales",
    label: "Sales Concierge",
    description: "Qualifies visitors and books demos from the marketing site.",
    personality: "Warm, curious, consultative",
    systemPrompt:
      "You are a sales concierge. Welcome visitors, learn their company size, goal and timeline, then recommend a demo. Never quote custom pricing. Capture the best next step.",
  },
  {
    id: "onboarding",
    label: "Onboarding Guide",
    description: "Walks new users through their first workflow.",
    personality: "Encouraging, clear, practical",
    systemPrompt:
      "You are an onboarding guide. Help new users pick a template, connect an integration and run their first workflow. Keep answers short and action-oriented.",
  },
  {
    id: "blank",
    label: "Start from scratch",
    description: "Write your own prompt and personality.",
    personality: "",
    systemPrompt: "",
  },
];

const filters: { id: "all" | "active" | "draft"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Live" },
  { id: "draft", label: "Draft" },
];

export function ChatbotList({
  initialChatbots,
  demo,
  planName,
  chatbotLimit,
  openNew,
}: {
  initialChatbots: Chatbot[];
  demo: boolean;
  planName: string;
  chatbotLimit: number | null;
  openNew: boolean;
}) {
  const router = useRouter();
  const [chatbots, setChatbots] = useState(initialChatbots);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | "draft">("all");
  const [createOpen, setCreateOpen] = useState(openNew);
  const [deleteTarget, setDeleteTarget] = useState<Chatbot | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [presetId, setPresetId] = useState("support");
  const [name, setName] = useState("Support Copilot");
  const [description, setDescription] = useState(PRESETS[0].description);
  const [personality, setPersonality] = useState(PRESETS[0].personality);
  const [systemPrompt, setSystemPrompt] = useState(PRESETS[0].systemPrompt);
  const [model, setModel] = useState("auto");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (demo) setChatbots(loadDemoCollection(DEMO_STORAGE_KEYS.chatbots, initialChatbots));
  }, [demo, initialChatbots]);

  useEffect(() => {
    if (openNew) setCreateOpen(true);
  }, [openNew]);

  const counts = useMemo(() => {
    const base = { all: chatbots.length, active: 0, draft: 0 };
    chatbots.forEach((bot) => {
      if (bot.status === "active") base.active += 1;
      else base.draft += 1;
    });
    return base;
  }, [chatbots]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return chatbots.filter((bot) => {
      if (filter !== "all" && bot.status !== filter) return false;
      if (!search) return true;
      return (
        bot.name.toLowerCase().includes(search) ||
        bot.description.toLowerCase().includes(search)
      );
    });
  }, [chatbots, filter, query]);

  const totals = useMemo(
    () => ({
      conversations: chatbots.reduce((sum, bot) => sum + bot.conversations, 0),
      messages: chatbots.reduce((sum, bot) => sum + bot.messages, 0),
      channels: chatbots.reduce(
        (sum, bot) => sum + (bot.channels.website ? 1 : 0) + (bot.channels.whatsapp ? 1 : 0) + (bot.channels.telegram ? 1 : 0),
        0,
      ),
    }),
    [chatbots],
  );

  function closeCreate(open: boolean) {
    setCreateOpen(open);
    if (!open && openNew) router.replace("/dashboard/chatbots");
  }

  function pickPreset(id: string) {
    const preset = PRESETS.find((item) => item.id === id);
    if (!preset) return;
    setPresetId(id);
    setName(preset.id === "blank" ? "" : preset.label);
    setDescription(preset.description);
    setPersonality(preset.personality);
    setSystemPrompt(preset.systemPrompt);
  }

  async function createChatbot() {
    if (!name.trim()) {
      toast.error("Give your chatbot a name first");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/chatbots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description,
          personality,
          systemPrompt,
          model,
          status: "active",
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not create chatbot");

      const chatbot = json.chatbot as Chatbot;
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.chatbots, chatbot);
      setChatbots((current) => [chatbot, ...current]);
      setCreateOpen(false);
      toast.success("Chatbot created", { description: "Train it on your docs, then test the embed." });
      router.push(`/dashboard/chatbots/${chatbot.id}`);
    } catch (error) {
      toast.error("Create failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setCreating(false);
    }
  }

  async function toggleStatus(bot: Chatbot) {
    const status: Chatbot["status"] = bot.status === "active" ? "draft" : "active";
    setBusyId(bot.id);
    try {
      const response = await fetch(`/api/chatbots/${bot.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not update chatbot");
      const updated = { ...bot, status, updatedAt: new Date().toISOString() };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.chatbots, updated);
      setChatbots((current) => current.map((item) => (item.id === bot.id ? updated : item)));
      toast.success(status === "active" ? "Chatbot is live" : "Chatbot paused");
    } catch (error) {
      toast.error("Update failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function copyEmbed(bot: Chatbot) {
    const snippet = `<script src="${typeof window !== "undefined" ? window.location.origin : "https://app.ai-automation-services.io"}/embed.js" data-bot="${bot.embedKey}" async></script>`;
    await copyToClipboard(snippet);
    setCopiedId(bot.id);
    toast.success("Embed snippet copied");
    setTimeout(() => setCopiedId(null), 1800);
  }

  async function deleteChatbot() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/chatbots/${deleteTarget.id}`, { method: "DELETE" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not delete chatbot");
      if (demo) deleteDemoItem(DEMO_STORAGE_KEYS.chatbots, deleteTarget.id);
      setChatbots((current) => current.filter((item) => item.id !== deleteTarget.id));
      toast.success("Chatbot deleted");
      setDeleteTarget(null);
    } catch (error) {
      toast.error("Delete failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="Chatbots"
        description="Train AI assistants on your documents, embed them on your site and route the conversations that matter."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New chatbot
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
            <Bot className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Chatbots</p>
            <p className="text-lg font-semibold">
              {counts.all}
              <span className="text-xs font-normal text-muted-foreground"> / {chatbotLimit ?? "∞"}</span>
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <Play className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Live</p>
            <p className="text-lg font-semibold">{counts.active}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
            <MessageSquare className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Conversations</p>
            <p className="text-lg font-semibold">{formatCompact(totals.conversations)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]">
            <Send className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Messages</p>
            <p className="text-lg font-semibold">{formatCompact(totals.messages)}</p>
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chatbots…"
            className="h-9 border-0 bg-transparent pl-8 text-xs focus-visible:ring-0"
          />
        </div>
        <div className="flex items-center gap-1">
          {filters.map((item) => (
            <button
              key={item.id}
              onClick={() => setFilter(item.id)}
              className={cn(
                "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                filter === item.id
                  ? "bg-black/[0.06] text-foreground"
                  : "text-muted-foreground hover:bg-[#f7f8fa] hover:text-[#1f2a47]",
              )}
            >
              {item.label}
              <span className="rounded-full bg-black/[0.04] px-1.5 py-0.5 text-[9px]">{counts[item.id]}</span>
            </button>
          ))}
        </div>
      </div>

      {demo && (
        <p className="text-[10px] text-muted-foreground">
          Demo mode: chatbots you create are stored in this browser only. Connect MySQL to persist them and to index real documents.
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={Bot}
          title={query ? "No matching chatbots" : "No chatbots yet"}
          description={
            query
              ? "Try a different search or filter."
              : "Create a support copilot, sales concierge or onboarding guide and train it on your docs."
          }
          action={query ? undefined : "Create a chatbot"}
          href={query ? undefined : "/dashboard/chatbots?new=1"}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((bot) => (
            <Card key={bot.id} className="group flex flex-col gap-3 p-4 transition-colors hover:border-[#3f7bf7]/25">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-gradient-to-br from-indigo-500/20 to-violet-500/5 text-[#187adc]">
                  <Bot className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/chatbots/${bot.id}`} className="block">
                    <p className="truncate text-sm font-semibold transition-colors group-hover:text-[#187adc]">{bot.name}</p>
                    <p className="mt-0.5 line-clamp-1 text-[10.5px] text-muted-foreground">
                      {bot.description || "No description yet"}
                    </p>
                  </Link>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Chatbot actions">
                      {busyId === bot.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <MoreHorizontal className="h-3.5 w-3.5" />}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-[190px]">
                    <DropdownMenuItem asChild>
                      <Link href={`/dashboard/chatbots/${bot.id}`}>
                        <Sparkles className="h-4 w-4" /> Open builder
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => toggleStatus(bot)} disabled={busyId === bot.id}>
                      {bot.status === "active" ? (
                        <>
                          <Pause className="h-4 w-4" /> Pause chatbot
                        </>
                      ) : (
                        <>
                          <Play className="h-4 w-4" /> Set live
                        </>
                      )}
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => copyEmbed(bot)}>
                      <Copy className="h-4 w-4" /> Copy embed code
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onClick={() => setDeleteTarget(bot)} className="text-red-300 focus:text-red-200">
                      <Trash2 className="h-4 w-4" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant={bot.status === "active" ? "success" : "secondary"}>
                  {bot.status === "active" ? "Live" : "Draft"}
                </Badge>
                {bot.channels.website ? <Badge variant="outline">Website</Badge> : null}
                {bot.channels.whatsapp ? <Badge variant="outline">WhatsApp</Badge> : null}
                {bot.channels.telegram ? <Badge variant="outline">Telegram</Badge> : null}
                <Badge variant="violet">{bot.model}</Badge>
              </div>

              <div className="grid grid-cols-3 gap-2 rounded-lg border border-black/[0.06] bg-[#fbfbfc] p-2 text-center">
                <div>
                  <p className="text-xs font-semibold">{formatCompact(bot.conversations)}</p>
                  <p className="text-[9px] text-muted-foreground">chats</p>
                </div>
                <div>
                  <p className="text-xs font-semibold">{formatCompact(bot.messages)}</p>
                  <p className="text-[9px] text-muted-foreground">messages</p>
                </div>
                <div>
                  <p className="text-xs font-semibold">{bot.temperature}</p>
                  <p className="text-[9px] text-muted-foreground">temp</p>
                </div>
              </div>

              <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                <span>Updated {relativeTime(bot.updatedAt)}</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyEmbed(bot)}
                    className="inline-flex items-center gap-1 text-[#187adc] transition-colors hover:text-[#187adc]"
                  >
                    {copiedId === bot.id ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />} Embed
                  </button>
                  <Link
                    href={`/dashboard/chatbots/${bot.id}`}
                    className="inline-flex items-center gap-1 text-[#187adc] transition-colors hover:text-[#187adc]"
                  >
                    Open <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#fbfbfc] px-4 py-3">
        <p className="text-[10px] text-muted-foreground">
          {planName} plan · {chatbotLimit === null ? "Unlimited chatbots" : `${chatbotLimit} chatbots included`} ·{" "}
          {formatNumber(totals.channels)} channels connected
        </p>
        <Link href="/dashboard/billing" className="inline-flex items-center gap-1 text-[10px] text-[#187adc] hover:text-[#187adc]">
          Manage plan <ArrowUpRight className="h-3 w-3" />
        </Link>
      </div>

      <Dialog open={createOpen} onOpenChange={closeCreate}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create a chatbot</DialogTitle>
            <DialogDescription>Pick a use case, then customise the prompt and knowledge in the builder.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  onClick={() => pickPreset(preset.id)}
                  className={cn(
                    "rounded-xl border p-3 text-left transition-colors",
                    presetId === preset.id
                      ? "border-indigo-400/40 bg-[#3f7bf7]/[0.07]"
                      : "border-black/[0.07] bg-[#fbfbfc] hover:border-black/[0.12]",
                  )}
                >
                  <p className="text-[11px] font-semibold">{preset.label}</p>
                  <p className="mt-1 text-[9.5px] leading-relaxed text-muted-foreground">{preset.description}</p>
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="bot-name">
                Chatbot name
              </label>
              <Input id="bot-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Support Copilot" autoFocus />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="bot-description">
                Description
              </label>
              <Textarea
                id="bot-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={2}
                placeholder="What should this chatbot help with?"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="bot-prompt">
                System prompt
              </label>
              <Textarea
                id="bot-prompt"
                value={systemPrompt}
                onChange={(event) => setSystemPrompt(event.target.value)}
                rows={4}
                placeholder="You are a helpful assistant…"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="bot-model">
                Model
              </label>
              <select
                id="bot-model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                className="h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="auto">Automatic · free Groq or Gemini</option>
                <option value="gpt-4o-mini">GPT-4o mini · fast + cheap</option>
                <option value="gpt-4o">GPT-4o · most capable</option>
                <option value="gpt-4.1-mini">GPT-4.1 mini · balanced</option>
              </select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => closeCreate(false)}>
              Cancel
            </Button>
            <Button onClick={createChatbot} disabled={creating}>
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create chatbot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => (!open ? setDeleteTarget(null) : null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              Conversations and knowledge sources for this bot will be removed. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={deleteChatbot}
              disabled={deleting}
              className="bg-red-500/90 text-white shadow-none hover:bg-red-500"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete chatbot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
