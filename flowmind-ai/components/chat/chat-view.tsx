"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Markdown } from "@/components/docs/markdown";
import { DictateButton } from "@/components/studio/dictate-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/utils";

interface Turn {
  role: "user" | "assistant";
  content: string;
}

export function ChatView() {
  const [threads, setThreads] = useState<{ id: string; title: string }[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const loadThreads = useCallback(async () => {
    try {
      setThreads((await api("/api/chat")).threads);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [turns.length, busy]);

  async function open(id: string) {
    try {
      setTurns((await api(`/api/chat/${id}`)).turns);
      setThreadId(id);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function send() {
    const message = draft.trim();
    if (!message || busy) return;
    setBusy(true);
    setDraft("");
    setTurns((current) => [...current, { role: "user", content: message }]);
    try {
      const data = await api("/api/chat", "POST", { threadId: threadId ?? undefined, message });
      setThreadId(data.threadId);
      setTurns((current) => [...current, { role: "assistant", content: data.reply }]);
      void loadThreads();
    } catch (error) {
      toast.error((error as Error).message);
      setTurns((current) => current.slice(0, -1));
      setDraft(message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this chat?")) return;
    await api(`/api/chat/${id}`, "DELETE").catch((error) => toast.error((error as Error).message));
    if (id === threadId) {
      setThreadId(null);
      setTurns([]);
    }
    void loadThreads();
  }

  return (
    <div>
      <PageHeader
        title="AI Chat"
        description="Ask anything: drafts, ideas, translations, code. Each answer uses 1 credit."
        actions={
          <Button size="sm" variant="outline" onClick={() => (setThreadId(null), setTurns([]))}>
            <Plus className="h-3.5 w-3.5" /> New chat
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <Card className="max-h-[65vh] space-y-1 overflow-y-auto p-2">
          {threads.length === 0 ? <p className="p-2 text-xs text-muted-foreground">No chats yet.</p> : null}
          {threads.map((thread) => (
            <div key={thread.id} className={cn("group flex items-center rounded-lg", thread.id === threadId && "bg-[#3f7bf7]/[0.08]")}>
              <button onClick={() => open(thread.id)} className="min-w-0 flex-1 truncate px-2 py-2 text-left text-xs">
                {thread.title}
              </button>
              <button onClick={() => remove(thread.id)} aria-label="Delete chat" className="px-2 text-slate-400 hover:text-red-500">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </Card>
        <Card className="flex h-[65vh] flex-col p-3">
          <div className="flex-1 space-y-3 overflow-y-auto">
            {turns.length === 0 ? <p className="pt-10 text-center text-sm text-muted-foreground">Start by typing or dictating a question.</p> : null}
            {turns.map((turn, index) => (
              <div key={index} className={cn("flex", turn.role === "user" && "justify-end")}>
                <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", turn.role === "user" ? "bg-[#187adc] text-white" : "bg-[#f4f5f7]")}>
                  {turn.role === "user" ? <p className="whitespace-pre-wrap">{turn.content}</p> : <Markdown source={turn.content} />}
                  {turn.role === "assistant" ? (
                    <button
                      onClick={() => navigator.clipboard.writeText(turn.content).then(() => toast.success("Copied"))}
                      aria-label="Copy answer"
                      className="mt-1 text-slate-400 hover:text-slate-700"
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
            {busy ? <p className="text-xs text-muted-foreground">Thinking...</p> : null}
            <div ref={bottom} />
          </div>
          <div className="mt-3 flex items-end gap-2">
            <Textarea
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void send();
                }
              }}
              rows={2}
              placeholder="Message the assistant (Shift+Enter for a new line)"
              className="min-h-[52px] flex-1"
            />
            <DictateButton onText={(text) => setDraft((current) => `${current} ${text}`.trim())} />
            <Button onClick={send} disabled={busy || !draft.trim()} aria-label="Send">
              <Send className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
