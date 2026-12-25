"use client";

import { useEffect, useState } from "react";
import { Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

interface State {
  connected: boolean;
  username: string;
}

export function TelegramPanel({ chatbotId, demo, live, onChange }: { chatbotId: string; demo: boolean; live: boolean; onChange: (connected: boolean) => void }) {
  const [state, setState] = useState<State | null>(null);
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const url = `/api/chatbots/${chatbotId}/telegram`;

  useEffect(() => {
    if (demo) return;
    api<State>(url).then(setState).catch(() => setState({ connected: false, username: "" }));
  }, [demo, url]);

  async function change(method: "POST" | "DELETE") {
    setBusy(true);
    try {
      const next = await api<State>(url, method, method === "POST" ? { token } : undefined);
      setState(next);
      setToken("");
      onChange(next.connected);
      toast.success(next.connected ? `Connected to @${next.username}` : "Telegram disconnected");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-black/[0.07] p-3">
      <p className="flex items-center gap-2 text-xs font-medium">
        <Send className="h-3.5 w-3.5 text-[#187adc]" /> Telegram
      </p>
      {demo ? (
        <p className="text-[10px] text-muted-foreground">Connect a database to use Telegram.</p>
      ) : !state ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
      ) : state.connected ? (
        <>
          <p className="text-[10px] text-muted-foreground">
            Connected to{" "}
            <a href={`https://t.me/${state.username}`} target="_blank" rel="noreferrer" className="font-medium text-[#187adc] underline">
              @{state.username}
            </a>
            {live ? "." : ". Set the chatbot live and it will answer there."}
          </p>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => change("DELETE")}>
            Disconnect
          </Button>
        </>
      ) : (
        <>
          <p className="text-[10px] leading-relaxed text-muted-foreground">
            In Telegram, message @BotFather, send /newbot, then paste the token it gives you here. It is free.
          </p>
          <div className="flex gap-2">
            <Input type="password" value={token} onChange={(event) => setToken(event.target.value)} placeholder="Bot token" autoComplete="off" className="h-8 text-xs" />
            <Button type="button" size="sm" disabled={busy || token.trim().length < 20} onClick={() => change("POST")}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null} Connect
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
