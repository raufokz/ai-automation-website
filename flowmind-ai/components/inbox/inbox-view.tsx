"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bot, Send, User } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { cn, relativeTime } from "@/lib/utils";

interface Conversation {
  id: string;
  bot: string;
  handoff: boolean;
  email: string;
  name: string;
  channel: string;
  preview: string;
  lastMessageAt: string;
}

interface Message {
  id: string;
  from: "user" | "assistant" | "agent" | "system";
  content: string;
  at: string;
}

export function InboxView() {
  const [status, setStatus] = useState<"open" | "resolved">("open");
  const [list, setList] = useState<Conversation[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const data = await api<{ conversations: Conversation[] }>(`/api/inbox?status=${status}`);
      setList(data.conversations);
      if (activeId) {
        const thread = await api<{ messages: Message[] }>(`/api/inbox/${activeId}`);
        setMessages(thread.messages);
      }
    } catch {
      // The next poll tries again.
    }
  }, [status, activeId]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 5_000);
    return () => window.clearInterval(timer);
  }, [load]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  const active = list?.find((item) => item.id === activeId) ?? null;

  async function change(body: { handoff?: boolean; status?: "open" | "resolved" }) {
    if (!activeId) return;
    try {
      await api(`/api/inbox/${activeId}`, "PATCH", body);
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!activeId || !reply.trim()) return;
    setBusy(true);
    try {
      await api(`/api/inbox/${activeId}`, "POST", { reply });
      setReply("");
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Inbox"
        description="Every website and Telegram chat. Reply yourself and the bot steps aside; hand it back whenever you like."
        actions={(["open", "resolved"] as const).map((value) => (
          <Button
            key={value}
            size="sm"
            variant={status === value ? "default" : "outline"}
            onClick={() => {
              setStatus(value);
              setActiveId(null);
              setMessages([]);
            }}
          >
            {value === "open" ? "Open" : "Resolved"}
          </Button>
        ))}
      />
      <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
        <Card className="max-h-[70vh] divide-y divide-black/5 overflow-y-auto">
          {list?.length === 0 ? (
            <p className="p-4 text-xs text-slate-500">No {status} chats. Add the chat widget from a chatbot&apos;s page to your website.</p>
          ) : null}
          {list?.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setMessages([]);
                setActiveId(item.id);
              }}
              className={cn("block w-full p-3 text-left hover:bg-black/[0.02]", item.id === activeId && "bg-[#3f7bf7]/[0.07]")}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-[#1f2a47]">{item.name}</span>
                <span className="shrink-0 text-[10px] text-slate-400">{relativeTime(item.lastMessageAt)}</span>
              </div>
              <p className="mt-1 truncate text-xs text-slate-500">{item.preview}</p>
              <div className="mt-1.5 flex gap-1.5">
                <Badge variant="outline">{item.bot}</Badge>
                {item.channel === "telegram" ? <Badge variant="secondary">Telegram</Badge> : null}
                {item.handoff ? <Badge>Needs a person</Badge> : null}
              </div>
            </button>
          ))}
        </Card>

        <Card className="flex h-[70vh] flex-col">
          {!active ? (
            <p className="m-auto text-xs text-slate-500">Choose a conversation.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/5 p-3">
                <span className="text-xs font-semibold text-[#1f2a47]">
                  {active.name} · {active.handoff ? "you are replying" : "the bot is replying"}
                </span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => change({ handoff: !active.handoff })}>
                    {active.handoff ? <Bot className="h-3.5 w-3.5" /> : <User className="h-3.5 w-3.5" />}
                    {active.handoff ? "Hand back to bot" : "Take over"}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => change({ status: status === "open" ? "resolved" : "open" })}>
                    {status === "open" ? "Resolve" : "Reopen"}
                  </Button>
                </div>
              </div>
              <div className="flex-1 space-y-2 overflow-y-auto p-3">
                {messages.map((message) =>
                  message.from === "system" ? (
                    <p key={message.id} className="text-center text-[10px] text-slate-400">
                      {message.content}
                    </p>
                  ) : (
                    <div
                      key={message.id}
                      className={cn(
                        "max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-xs",
                        message.from === "user" ? "bg-slate-100 text-[#1f2a47]" : "ml-auto bg-[#3f7bf7] text-white",
                      )}
                    >
                      {message.content}
                      <span className="mt-1 block text-[9px] opacity-60">
                        {message.from === "assistant" ? "Bot · " : ""}
                        {new Date(message.at).toLocaleTimeString()}
                      </span>
                    </div>
                  ),
                )}
                <div ref={bottom} />
              </div>
              <form onSubmit={send} className="flex gap-2 border-t border-black/5 p-3">
                <Input value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a reply…" maxLength={4000} />
                <Button type="submit" size="sm" disabled={busy || !reply.trim()}>
                  <Send className="h-3.5 w-3.5" /> Send
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
