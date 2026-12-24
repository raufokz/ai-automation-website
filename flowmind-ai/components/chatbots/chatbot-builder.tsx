"use client";

import { useEffect, useRef, useState } from "react";
import type { ChangeEvent, ComponentType, FormEvent, ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  Database,
  FileText,
  Globe,
  Link2,
  Loader2,
  MessageSquare,
  Save,
  Send,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import {
  deleteDemoItem,
  DEMO_STORAGE_KEYS,
  getDemoItem,
  loadDemoCollection,
  saveDemoItem,
} from "@/lib/demo-store";
import { cn, copyToClipboard, formatNumber, relativeTime } from "@/lib/utils";
import type { Chatbot, ChatbotDocument, ChatMessage } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

interface BotForm {
  name: string;
  description: string;
  systemPrompt: string;
  personality: string;
  model: string;
  temperature: number;
  status: "active" | "draft";
  channels: Chatbot["channels"];
}

function toForm(bot: Chatbot | null): BotForm {
  return {
    name: bot?.name ?? "",
    description: bot?.description ?? "",
    systemPrompt: bot?.systemPrompt ?? "",
    personality: bot?.personality ?? "",
    model: bot?.model ?? "gpt-4o-mini",
    temperature: bot?.temperature ?? 0.3,
    status: bot?.status ?? "draft",
    channels: bot?.channels ?? { website: true, whatsapp: false, telegram: false },
  };
}

function welcomeMessage(bot: Chatbot): ChatMessage {
  return {
    id: "welcome",
    role: "assistant",
    content: `Hi! I'm ${bot.name}. Ask me anything to test how I sound before you embed me on your site.`,
    createdAt: new Date().toISOString(),
  };
}

const SUGGESTIONS = [
  "How do I connect Stripe?",
  "What's included in the Pro plan?",
  "How many credits does a workflow run use?",
  "Can I invite teammates?",
];

const DOC_MODES = [
  { id: "file" as const, label: "Upload file", icon: Upload },
  { id: "url" as const, label: "Add URL", icon: Link2 },
  { id: "text" as const, label: "Paste text", icon: ClipboardPaste },
];

const CHANNEL_LABELS: Record<keyof Chatbot["channels"], string> = {
  website: "Website widget",
  whatsapp: "WhatsApp",
  telegram: "Telegram",
};

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

export function ChatbotBuilder({
  initialChatbot,
  initialDocuments,
  demo,
  chatbotId,
  planName,
}: {
  initialChatbot: Chatbot | null;
  initialDocuments: ChatbotDocument[];
  demo: boolean;
  chatbotId: string;
  planName: string;
}) {
  const router = useRouter();
  const hydratedRef = useRef(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  const [hydrated, setHydrated] = useState(Boolean(initialChatbot));
  const [bot, setBot] = useState<Chatbot | null>(initialChatbot);
  const [form, setForm] = useState<BotForm>(() => toForm(initialChatbot));
  const [documents, setDocuments] = useState<ChatbotDocument[]>(initialDocuments);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    initialChatbot ? [welcomeMessage(initialChatbot)] : [],
  );
  const [tab, setTab] = useState("playground");

  // Settings
  const [saving, setSaving] = useState(false);

  // Playground
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [creditsLeft, setCreditsLeft] = useState<number | null>(null);

  // Training
  const [docMode, setDocMode] = useState<"file" | "url" | "text">("file");
  const [addingDoc, setAddingDoc] = useState(false);
  const [urlValue, setUrlValue] = useState("");
  const [textName, setTextName] = useState("");
  const [textValue, setTextValue] = useState("");
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null);

  // Embed
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [origin, setOrigin] = useState("https://app.ai-automation-services.io");

  // Credits guard
  const [upgrade, setUpgrade] = useState<{
    open: boolean;
    required?: number;
    remaining?: number;
    action: string;
  }>({ open: false, action: "AI action" });

  /* ---------------- Hydration (demo localStorage) ---------------- */

  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    const resolved = demo
      ? getDemoItem<Chatbot>(DEMO_STORAGE_KEYS.chatbots, chatbotId) ?? initialChatbot
      : initialChatbot;

    if (resolved) {
      setBot(resolved);
      setForm(toForm(resolved));
      setMessages([welcomeMessage(resolved)]);
    }

    if (demo) {
      const stored = loadDemoCollection<ChatbotDocument>(
        DEMO_STORAGE_KEYS.chatbotDocuments,
        initialDocuments,
      ).filter((document) => document.chatbotId === chatbotId);
      setDocuments(stored);
    } else {
      setDocuments(initialDocuments);
    }

    setHydrated(true);
    // The guard above keeps this from resetting local edits on router.refresh().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  /* ---------------- Settings ---------------- */

  async function saveSettings() {
    if (!bot) return;
    if (!form.name.trim()) {
      toast.error("Give your chatbot a name first");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        description: form.description,
        systemPrompt: form.systemPrompt,
        personality: form.personality,
        model: form.model,
        temperature: form.temperature,
        status: form.status,
        channels: form.channels,
      };

      const response = await fetch(`/api/chatbots/${chatbotId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not save chatbot");

      const updated: Chatbot =
        (json.chatbot as Chatbot | undefined) ?? {
          ...bot,
          ...payload,
          updatedAt: new Date().toISOString(),
        };

      setBot(updated);
      setForm(toForm(updated));
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.chatbots, updated);
      toast.success("Chatbot saved", { description: "Settings and prompt are up to date." });
      router.refresh();
    } catch (error) {
      toast.error("Save failed", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setSaving(false);
    }
  }

  /* ---------------- Playground ---------------- */

  async function sendMessage(prompt?: string) {
    const value = (prompt ?? input).trim();
    if (!value || sending || !bot) return;

    const history = messages
      .filter((message) => message.role !== "system" && message.id !== "welcome")
      .slice(-10)
      .map((message) => ({
        role: message.role === "assistant" ? ("assistant" as const) : ("user" as const),
        content: message.content,
      }));

    const optimistic: ChatMessage = {
      id: `local_${Date.now()}`,
      role: "user",
      content: value,
      createdAt: new Date().toISOString(),
    };

    setMessages((current) => [...current, optimistic]);
    setInput("");
    setSending(true);

    try {
      const response = await fetch(`/api/chatbots/${chatbotId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: value,
          history,
          bot: {
            name: form.name || bot.name,
            systemPrompt: form.systemPrompt,
            personality: form.personality,
            model: form.model,
            temperature: form.temperature,
          },
          documentNames: documents.filter((document) => document.status === "ready").map((document) => document.name),
        }),
      });
      const json = await response.json();

      if (response.status === 402) {
        setUpgrade({
          open: true,
          required: json.required,
          remaining: json.remaining,
          action: "chatbot reply",
        });
        return;
      }
      if (!response.ok) throw new Error(json.message ?? json.error ?? "The chatbot could not reply");

      const message = json.message as ChatMessage;
      const sources: string[] = json.demo ? [] : (json.documentsUsed ?? []);
      setMessages((current) => [
        ...current,
        sources.length ? { ...message, content: `${message.content}\n\nSources: ${sources.join(", ")}` } : message,
      ]);
      if (typeof json.creditsRemaining === "number") setCreditsLeft(json.creditsRemaining);
      if (typeof json.creditWarning === "string") {
        toast.warning("Reply sent, but the charge could not be logged", { description: json.creditWarning });
      }
      router.refresh();
    } catch (error) {
      toast.error("Message failed", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setSending(false);
    }
  }

  function handleChatSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage();
  }

  function clearChat() {
    if (!bot) return;
    setMessages([welcomeMessage(bot)]);
    setInput("");
  }

  /* ---------------- Training ---------------- */

  async function uploadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const body = new FormData();
    body.append("file", file);
    await addDocument(body, `Indexing ${file.name}…`);
  }

  async function addUrl() {
    if (!urlValue.trim()) {
      toast.error("Enter the URL to ingest");
      return;
    }
    const ok = await addDocument(
      { sourceType: "url", sourceUrl: urlValue.trim() },
      "Fetching and indexing URL…",
    );
    if (ok) setUrlValue("");
  }

  async function addText() {
    if (!textValue.trim()) {
      toast.error("Paste some text first");
      return;
    }
    const ok = await addDocument(
      {
        name: textName.trim() || "Pasted content",
        sourceType: "txt",
        content: textValue,
      },
      "Indexing content…",
    );
    if (ok) {
      setTextName("");
      setTextValue("");
    }
  }

  async function addDocument(body: FormData | Record<string, unknown>, label: string) {
    setAddingDoc(true);
    const toastId = toast.loading(label);
    try {
      const isForm = body instanceof FormData;
      const response = await fetch(`/api/chatbots/${chatbotId}/documents`, {
        method: "POST",
        headers: isForm ? undefined : { "Content-Type": "application/json" },
        body: isForm ? body : JSON.stringify(body),
      });
      const json = await response.json();

      if (response.status === 402) {
        toast.dismiss(toastId);
        setUpgrade({
          open: true,
          required: json.required,
          remaining: json.remaining,
          action: "knowledge source",
        });
        return false;
      }
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not index that source");

      const document = json.document as ChatbotDocument;
      setDocuments((current) => [document, ...current]);
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.chatbotDocuments, document);

      toast.success("Source indexed", {
        id: toastId,
        description: `${formatNumber(document.chunkCount)} chunks · ${json.creditsUsed ?? 3} credits used`,
      });
      router.refresh();
      return true;
    } catch (error) {
      toast.error("Ingestion failed", {
        id: toastId,
        description: error instanceof Error ? error.message : "Please try again.",
      });
      return false;
    } finally {
      setAddingDoc(false);
    }
  }

  async function removeDocument(document: ChatbotDocument) {
    setDeletingDocId(document.id);
    try {
      const response = await fetch(
        `/api/chatbots/${chatbotId}/documents?documentId=${encodeURIComponent(document.id)}`,
        { method: "DELETE" },
      );
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not delete the source");

      setDocuments((current) => current.filter((item) => item.id !== document.id));
      if (demo) deleteDemoItem(DEMO_STORAGE_KEYS.chatbotDocuments, document.id);
      toast.success("Knowledge source removed");
    } catch (error) {
      toast.error("Delete failed", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setDeletingDocId(null);
    }
  }

  /* ---------------- Embed ---------------- */

  async function copyEmbed() {
    if (!bot) return;
    const key = bot.embedKey || `fm_demo_${chatbotId.slice(-12)}`;
    const snippet = `<script src="${origin}/embed.js" data-bot="${key}" async></script>`;
    await copyToClipboard(snippet);
    setCopiedEmbed(true);
    toast.success("Embed snippet copied");
    setTimeout(() => setCopiedEmbed(false), 1800);
  }

  /* ---------------- Render ---------------- */

  if (!hydrated) {
    return (
      <div className="mx-auto max-w-6xl">
        <Card className="flex h-64 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </Card>
      </div>
    );
  }

  if (!bot) {
    return (
      <div className="mx-auto max-w-2xl py-20 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-black/[0.08] bg-[#f7f8fa]">
          <Bot className="h-5 w-5 text-muted-foreground" />
        </span>
        <h2 className="mt-4 text-lg font-semibold">Chatbot not found</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          This chatbot may have been deleted, or it only exists in a different browser.
        </p>
        <Button asChild className="mt-5" size="sm">
          <Link href="/dashboard/chatbots">Back to chatbots</Link>
        </Button>
      </div>
    );
  }

  const embedKey = bot.embedKey || `fm_demo_${chatbotId.slice(-12)}`;
  const snippet = `<script src="${origin}/embed.js" data-bot="${embedKey}" async></script>`;
  const totalChunks = documents.reduce((sum, document) => sum + document.chunkCount, 0);
  const readyDocuments = documents.filter((document) => document.status === "ready");

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <Link
            href="/dashboard/chatbots"
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-[#1f2a47]"
          >
            <ArrowLeft className="h-3 w-3" /> All chatbots
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <h2 className="truncate text-xl font-semibold tracking-tight">{form.name || "Untitled chatbot"}</h2>
            <Badge variant={form.status === "active" ? "success" : "secondary"}>
              {form.status === "active" ? "Live" : "Draft"}
            </Badge>
            <Badge variant="violet">{form.model}</Badge>
            {demo && <Badge variant="warning">Demo data</Badge>}
          </div>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
            {form.description || "Train this assistant on your docs, test replies and embed it on your site."}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="outline" size="sm" asChild>
            <Link href="/dashboard/chatbots">Back</Link>
          </Button>
          <Button size="sm" onClick={saveSettings} disabled={saving}>
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save changes
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MiniStat icon={MessageSquare} label="Conversations" value={formatNumber(bot.conversations)} />
        <MiniStat icon={Bot} label="Messages" value={formatNumber(bot.messages)} />
        <MiniStat icon={Database} label="Knowledge sources" value={formatNumber(documents.length)} />
        <MiniStat icon={Zap} label="Cost per reply" value="1 credit" />
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="flex w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="playground">
            <MessageSquare /> Playground
          </TabsTrigger>
          <TabsTrigger value="training">
            <Database /> Training
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Settings2 /> Settings
          </TabsTrigger>
          <TabsTrigger value="embed">
            <Code2 /> Embed
          </TabsTrigger>
        </TabsList>

        {/* ---------------------------- Playground ---------------------------- */}
        <TabsContent value="playground">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card className="flex h-[560px] flex-col overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-black/[0.06] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-gradient-to-br from-indigo-500/20 to-violet-500/5 text-[#187adc]">
                    <Bot className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold">{form.name || "Chatbot"}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {readyDocuments.length} source{readyDocuments.length === 1 ? "" : "s"} in context
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {creditsLeft !== null && (
                    <Badge variant="secondary">{formatNumber(creditsLeft)} credits left</Badge>
                  )}
                  <Badge variant="outline">
                    <Zap className="h-2.5 w-2.5" /> 1 credit
                  </Badge>
                  <Button variant="ghost" size="sm" onClick={clearChat} disabled={sending}>
                    Clear
                  </Button>
                </div>
              </div>

              <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto p-4 scrollbar-thin">
                {messages.map((message) => (
                  <ChatBubble key={message.id} message={message} botName={form.name || "Assistant"} />
                ))}
                {sending && (
                  <div className="flex items-end gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
                      <Bot className="h-3.5 w-3.5" />
                    </span>
                    <div className="flex items-center gap-1 rounded-2xl rounded-bl-sm border border-black/[0.07] bg-[#f7f8fa] px-3 py-2.5">
                      {[0, 1, 2].map((index) => (
                        <span
                          key={index}
                          className="h-1.5 w-1.5 animate-bounce rounded-full bg-indigo-300/80"
                          style={{ animationDelay: `${index * 120}ms` }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={handleChatSubmit} className="border-t border-black/[0.06] p-3">
                <div className="flex items-end gap-2">
                  <Textarea
                    value={input}
                    onChange={(event) => setInput(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        void sendMessage();
                      }
                    }}
                    rows={1}
                    placeholder="Ask your chatbot something…"
                    className="min-h-[42px] resize-none"
                    disabled={sending}
                  />
                  <Button type="submit" size="icon" disabled={sending || !input.trim()} aria-label="Send message">
                    {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  Each reply costs 1 credit. When your balance runs out the request is blocked before the model call.
                </p>
              </form>
            </Card>

            <div className="space-y-3">
              <Card className="p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold">
                  <Sparkles className="h-3.5 w-3.5 text-[#187adc]" /> Suggested tests
                </p>
                <div className="mt-2 space-y-1.5">
                  {SUGGESTIONS.map((suggestion) => (
                    <button
                      key={suggestion}
                      onClick={() => void sendMessage(suggestion)}
                      disabled={sending}
                      className="w-full rounded-lg border border-black/[0.06] bg-[#fbfbfc] px-2.5 py-2 text-left text-[11px] text-muted-foreground transition-colors hover:border-[#3f7bf7]/30 hover:bg-[#3f7bf7]/[0.05] hover:text-[#1f2a47] disabled:opacity-50"
                    >
                      {suggestion}
                    </button>
                  ))}
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">Knowledge context</p>
                  <Badge variant="secondary">{documents.length}</Badge>
                </div>
                {readyDocuments.length === 0 ? (
                  <p className="mt-2 text-[10px] leading-relaxed text-muted-foreground">
                    No sources indexed yet. The bot will answer from its system prompt only.
                  </p>
                ) : (
                  <div className="mt-2 space-y-1.5">
                    {readyDocuments.slice(0, 5).map((document) => (
                      <div key={document.id} className="flex items-center gap-2 text-[10.5px] text-muted-foreground">
                        {document.sourceType === "url" ? (
                          <Globe className="h-3 w-3 shrink-0 text-sky-300" />
                        ) : (
                          <FileText className="h-3 w-3 shrink-0 text-[#187adc]" />
                        )}
                        <span className="truncate">{document.name}</span>
                        <span className="ml-auto shrink-0 text-[9px]">{document.chunkCount} chunks</span>
                      </div>
                    ))}
                    {readyDocuments.length > 5 && (
                      <p className="text-[9.5px] text-muted-foreground">+{readyDocuments.length - 5} more</p>
                    )}
                  </div>
                )}
                <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setTab("training")}>
                  Manage sources
                </Button>
              </Card>

              <Card className="p-4">
                <p className="text-xs font-semibold">How testing works</p>
                <ul className="mt-2 space-y-1.5 text-[10px] leading-relaxed text-muted-foreground">
                  <li>• Demo mode returns a simulated answer, clearly labelled in the reply.</li>
                  <li>• Connected mode calls OpenAI with your prompt and indexed knowledge.</li>
                  <li>• Only successful replies are charged, so failures never cost credits.</li>
                </ul>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* ---------------------------- Training ---------------------------- */}
        <TabsContent value="training">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
            <Card className="p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">Add a knowledge source</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                    Text is extracted, chunked and indexed for retrieval. Each job costs 3 credits.
                  </p>
                </div>
                <Badge variant="outline">
                  <Zap className="h-2.5 w-2.5" /> 3 credits
                </Badge>
              </div>

              <div className="mt-3 flex items-center gap-1 rounded-lg border border-black/[0.07] bg-[#fbfbfc] p-1">
                {DOC_MODES.map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => setDocMode(mode.id)}
                    className={cn(
                      "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[10.5px] font-medium transition-colors",
                      docMode === mode.id
                        ? "bg-black/[0.06] text-foreground"
                        : "text-muted-foreground hover:bg-[#f7f8fa] hover:text-[#1f2a47]",
                    )}
                  >
                    <mode.icon className="h-3 w-3" /> {mode.label}
                  </button>
                ))}
              </div>

              <div className="mt-3">
                {docMode === "file" && (
                  <label
                    className={cn(
                      "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/[0.12] p-8 text-center transition-colors",
                      addingDoc ? "opacity-60" : "hover:border-indigo-400/40 hover:bg-indigo-500/[0.04]",
                    )}
                  >
                    {addingDoc ? (
                      <Loader2 className="h-5 w-5 animate-spin text-[#187adc]" />
                    ) : (
                      <Upload className="h-5 w-5 text-[#187adc]" />
                    )}
                    <span className="text-xs font-medium">Choose a PDF, TXT, MD or CSV</span>
                    <span className="text-[10px] text-muted-foreground">Up to 12 MB per file.</span>
                    <input
                      type="file"
                      accept=".pdf,.txt,.md,.csv"
                      className="hidden"
                      onChange={uploadFile}
                      disabled={addingDoc}
                    />
                  </label>
                )}

                {docMode === "url" && (
                  <div className="space-y-2">
                    <label className="text-[10px] font-medium text-muted-foreground" htmlFor="doc-url">
                      Public page URL
                    </label>
                    <Input
                      id="doc-url"
                      value={urlValue}
                      onChange={(event) => setUrlValue(event.target.value)}
                      placeholder="https://docs.example.com/help-center"
                      disabled={addingDoc}
                    />
                    <p className="text-[10px] leading-relaxed text-muted-foreground">
                      We fetch the page, strip navigation and index the readable text. Private or localhost URLs are
                      blocked for safety.
                    </p>
                    <Button size="sm" onClick={addUrl} disabled={addingDoc || !urlValue.trim()}>
                      {addingDoc ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5" />}
                      Add URL
                    </Button>
                  </div>
                )}

                {docMode === "text" && (
                  <div className="space-y-2">
                    <Input
                      value={textName}
                      onChange={(event) => setTextName(event.target.value)}
                      placeholder="Source name (optional)"
                      disabled={addingDoc}
                    />
                    <Textarea
                      value={textValue}
                      onChange={(event) => setTextValue(event.target.value)}
                      rows={7}
                      placeholder="Paste product docs, FAQs or policies here…"
                      disabled={addingDoc}
                    />
                    <Button size="sm" onClick={addText} disabled={addingDoc || !textValue.trim()}>
                      {addingDoc ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <ClipboardPaste className="h-3.5 w-3.5" />
                      )}
                      Index text
                    </Button>
                  </div>
                )}
              </div>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold">Knowledge sources</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    {documents.length} source{documents.length === 1 ? "" : "s"} · {formatNumber(totalChunks)} chunks
                  </p>
                </div>
                <Badge variant="secondary">{planName}</Badge>
              </div>

              {documents.length === 0 ? (
                <div className="mt-6 rounded-xl border border-dashed border-white/[0.1] p-8 text-center">
                  <Database className="mx-auto h-5 w-5 text-muted-foreground" />
                  <p className="mt-2 text-xs font-medium">No sources yet</p>
                  <p className="mt-1 text-[10px] text-muted-foreground">
                    Upload a file, add a URL or paste text to ground your answers.
                  </p>
                </div>
              ) : (
                <div className="mt-3 space-y-2">
                  {documents.map((document) => (
                    <div
                      key={document.id}
                      className="flex items-start gap-2.5 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-2.5"
                    >
                      <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-black/[0.07] bg-[#f9fafb] text-[#187adc]">
                        {document.sourceType === "url" ? <Globe className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[11px] font-medium">{document.name}</p>
                        <p className="mt-0.5 text-[9.5px] text-muted-foreground">
                          {document.sourceType.toUpperCase()} · {formatNumber(document.chunkCount)} chunks ·{" "}
                          {relativeTime(document.createdAt)}
                        </p>
                      </div>
                      <Badge variant={document.status === "ready" ? "success" : document.status === "failed" ? "destructive" : "warning"}>
                        {document.status}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-red-300"
                        onClick={() => removeDocument(document)}
                        disabled={deletingDocId === document.id}
                        aria-label={`Delete ${document.name}`}
                      >
                        {deletingDocId === document.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {demo && (
                <p className="mt-3 text-[9.5px] leading-relaxed text-muted-foreground">
                  Demo documents are stored in this browser. Connect MySQL to persist source text and run real
                  retrieval.
                </p>
              )}
            </Card>
          </div>
        </TabsContent>

        {/* ---------------------------- Settings ---------------------------- */}
        <TabsContent value="settings">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <Card className="space-y-4 p-5">
              <div>
                <p className="text-sm font-semibold">Identity & prompt</p>
                <p className="mt-0.5 text-[10px] text-muted-foreground">
                  These values shape every reply, in the playground and on the embed.
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Chatbot name">
                  <Input
                    value={form.name}
                    onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                    placeholder="Support Copilot"
                  />
                </Field>
                <Field label="Model">
                  <select
                    value={form.model}
                    onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}
                    className="h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    <option value="gpt-4o-mini">GPT-4o mini · fast + cheap</option>
                    <option value="gpt-4o">GPT-4o · most capable</option>
                    <option value="gpt-4.1-mini">GPT-4.1 mini · balanced</option>
                  </select>
                </Field>
              </div>

              <Field label="Description">
                <Input
                  value={form.description}
                  onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                  placeholder="What should this chatbot help with?"
                />
              </Field>

              <Field label="Personality">
                <Input
                  value={form.personality}
                  onChange={(event) => setForm((current) => ({ ...current, personality: event.target.value }))}
                  placeholder="Friendly, concise, solution-oriented"
                />
              </Field>

              <Field label="System prompt">
                <Textarea
                  value={form.systemPrompt}
                  onChange={(event) => setForm((current) => ({ ...current, systemPrompt: event.target.value }))}
                  rows={8}
                  placeholder="You are a helpful assistant…"
                />
              </Field>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground" htmlFor="temperature">
                    Temperature
                  </label>
                  <span className="text-[11px] font-semibold text-[#187adc]">{form.temperature.toFixed(1)}</span>
                </div>
                <input
                  id="temperature"
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={form.temperature}
                  onChange={(event) =>
                    setForm((current) => ({ ...current, temperature: Number(event.target.value) }))
                  }
                  className="mt-1.5 w-full accent-indigo-500"
                />
                <p className="mt-1 text-[9.5px] text-muted-foreground">
                  Lower is more factual and consistent; higher is more creative.
                </p>
              </div>
            </Card>

            <div className="space-y-3">
              <Card className="space-y-4 p-5">
                <div>
                  <p className="text-sm font-semibold">Availability & channels</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground">
                    Paused chatbots keep their settings but stop answering.
                  </p>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-black/[0.07] bg-[#fbfbfc] p-3">
                  <div>
                    <p className="text-xs font-medium">Chatbot is live</p>
                    <p className="text-[10px] text-muted-foreground">
                      {form.status === "active" ? "Visible on connected channels" : "Hidden from visitors"}
                    </p>
                  </div>
                  <Switch
                    checked={form.status === "active"}
                    onCheckedChange={(checked) =>
                      setForm((current) => ({ ...current, status: checked ? "active" : "draft" }))
                    }
                  />
                </div>

                <div className="space-y-2.5">
                  {(Object.keys(CHANNEL_LABELS) as (keyof Chatbot["channels"])[]).map((channel) => (
                    <div key={channel} className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        {channel === "website" ? (
                          <Globe className="h-3.5 w-3.5 text-[#187adc]" />
                        ) : (
                          <MessageSquare className="h-3.5 w-3.5 text-[#5f5fd0]" />
                        )}
                        <span className="text-xs">{CHANNEL_LABELS[channel]}</span>
                      </div>
                      <Switch
                        checked={form.channels[channel]}
                        onCheckedChange={(checked) =>
                          setForm((current) => ({
                            ...current,
                            channels: { ...current.channels, [channel]: checked },
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>

                <p className="text-[9.5px] leading-relaxed text-muted-foreground">
                  WhatsApp and Telegram require a connected channel in Integrations before messages can be delivered.
                </p>
              </Card>

              <Card className="p-5">
                <p className="text-sm font-semibold">Usage snapshot</p>
                <div className="mt-3 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Conversations</span>
                    <span className="font-medium">{formatNumber(bot.conversations)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Messages</span>
                    <span className="font-medium">{formatNumber(bot.messages)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Indexed chunks</span>
                    <span className="font-medium">{formatNumber(totalChunks)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-muted-foreground">Last updated</span>
                    <span className="font-medium">{relativeTime(bot.updatedAt)}</span>
                  </div>
                </div>
                <Button className="mt-4 w-full" size="sm" onClick={saveSettings} disabled={saving}>
                  {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save changes
                </Button>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* ---------------------------- Embed ---------------------------- */}
        <TabsContent value="embed">
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Card className="p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Embed on your website</p>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">
                    Add this snippet before the closing <code className="rounded bg-black/[0.04] px-1">&lt;/body&gt;</code> tag.
                    The widget loads asynchronously and stays out of the way.
                  </p>
                </div>
                <Badge variant={form.status === "active" ? "success" : "secondary"}>
                  {form.status === "active" ? "Live" : "Draft"}
                </Badge>
              </div>

              <div className="relative mt-3">
                <pre className="overflow-x-auto rounded-xl border border-black/[0.07] bg-[#f7f8fa] p-3 pr-11 font-mono text-[11px] leading-relaxed text-[#187adc]">
                  {snippet}
                </pre>
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute right-1.5 top-1.5 h-7 w-7"
                  onClick={copyEmbed}
                  aria-label="Copy embed snippet"
                >
                  {copiedEmbed ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
              </div>

              <div className="mt-4 space-y-3">
                {[
                  {
                    title: "Copy the snippet",
                    body: "The data-bot attribute links this widget to the chatbot above. Keep it unchanged.",
                  },
                  {
                    title: "Paste it on every page",
                    body: "Most teams add it to their global footer or layout template so the bubble follows visitors.",
                  },
                  {
                    title: "Test before launch",
                    body: "The widget answers only while the bot is live and the Website channel is on. Until then visitors see nothing.",
                  },
                ].map((step, index) => (
                  <div key={step.title} className="flex gap-2.5">
                    <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full border border-[#3f7bf7]/25 bg-[#3f7bf7]/[0.08] text-[9px] font-semibold text-[#187adc]">
                      {index + 1}
                    </span>
                    <div>
                      <p className="text-[11px] font-medium">{step.title}</p>
                      <p className="mt-0.5 text-[10px] leading-relaxed text-muted-foreground">{step.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <div className="space-y-3">
              <Card className="p-5">
                <p className="text-sm font-semibold">Connected channels</p>
                <div className="mt-3 space-y-2">
                  {(Object.keys(CHANNEL_LABELS) as (keyof Chatbot["channels"])[]).map((channel) => (
                    <div key={channel} className="flex items-center justify-between text-[11px]">
                      <span className="text-muted-foreground">{CHANNEL_LABELS[channel]}</span>
                      <Badge variant={form.channels[channel] ? "success" : "secondary"}>
                        {form.channels[channel] ? "Enabled" : "Off"}
                      </Badge>
                    </div>
                  ))}
                </div>
                <Button variant="outline" size="sm" className="mt-3 w-full" asChild>
                  <Link href="/dashboard/integrations">Manage integrations</Link>
                </Button>
              </Card>

              <Card className="p-5">
                <p className="text-sm font-semibold">Embed key</p>
                <p className="mt-2 break-all rounded-lg border border-black/[0.07] bg-[#fbfbfc] px-2.5 py-2 font-mono text-[10.5px] text-[#187adc]">
                  {embedKey}
                </p>
                <p className="mt-2 text-[9.5px] leading-relaxed text-muted-foreground">
                  Public by design: the key only identifies the bot. Messages are still metered and rate-limited on the
                  server.
                </p>
              </Card>

              {demo && (
                <Card className="border-amber-400/15 bg-amber-500/[0.04] p-4">
                  <p className="text-[10.5px] font-medium text-amber-700">Demo note</p>
                  <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
                    The widget needs a connected database. Set MYSQL_DATABASE to serve real conversations.
                  </p>
                </Card>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>

      <UpgradeDialog
        open={upgrade.open}
        onOpenChange={(open) => setUpgrade((current) => ({ ...current, open }))}
        actionLabel={upgrade.action}
        required={upgrade.required}
        remaining={upgrade.remaining}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Small presentational helpers                                        */
/* ------------------------------------------------------------------ */

function MiniStat({
  icon: Icon,
  label,
  value,
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
}) {
  return (
    <Card className="flex items-center gap-3 p-3.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="truncate text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="truncate text-lg font-semibold">{value}</p>
      </div>
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}

function ChatBubble({ message, botName }: { message: ChatMessage; botName: string }) {
  const isUser = message.role === "user";

  if (isUser) {
    return (
      <div className="flex justify-end">
        <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-gradient-to-br from-indigo-500 to-violet-500 px-3 py-2 text-[12px] leading-relaxed text-white shadow-lg shadow-[#3f7bf7]/10">
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-end gap-2">
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
        <Bot className="h-3.5 w-3.5" />
      </span>
      <div className="max-w-[82%] rounded-2xl rounded-bl-sm border border-black/[0.07] bg-[#f7f8fa] px-3 py-2">
        <p className="whitespace-pre-wrap text-[12px] leading-relaxed text-foreground/90">{message.content}</p>
        <p className="mt-1 text-[9px] text-muted-foreground">
          {botName}
          {typeof message.credits === "number" ? ` · ${message.credits} credit` : ""}
        </p>
      </div>
    </div>
  );
}
