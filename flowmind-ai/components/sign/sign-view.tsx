"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";

interface SignRow {
  id: string;
  title: string;
  signerName: string;
  signerEmail: string;
  status: "sent" | "signed" | "declined";
  path: string;
}

const EMPTY = { title: "", body: "", signerName: "", signerEmail: "" };

export function SignView({ role }: { role: string }) {
  const [requests, setRequests] = useState<SignRow[] | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setRequests((await api("/api/sign")).requests);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, []);

  useEffect(() => void load(), [load]);

  const copy = (path: string) => navigator.clipboard.writeText(`${window.location.origin}${path}`).then(() => toast.success("Signing link copied"));

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const data = await api("/api/sign", "POST", form);
      setForm(EMPTY);
      await load();
      toast.success(data.emailed ? "Sent to the signer by email" : "Created. No email sender is set up, so copy the link and send it yourself.");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this document and its signature?")) return;
    await api(`/api/sign/${id}`, "DELETE").catch((error) => toast.error((error as Error).message));
    void load();
  }

  const set = (key: keyof typeof EMPTY) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((current) => ({ ...current, [key]: event.target.value }));

  return (
    <div>
      <PageHeader
        title="E-Sign"
        description="Send a document for a simple electronic signature. The signed copy records the name, drawing, time and address. It is not a certified digital signature."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="h-fit p-4">
          <form onSubmit={send} className="space-y-3">
            <Input value={form.title} onChange={set("title")} placeholder="Document title" aria-label="Document title" required />
            <Textarea value={form.body} onChange={set("body")} placeholder="Document text (Markdown works)" aria-label="Document text" rows={10} required minLength={20} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input value={form.signerName} onChange={set("signerName")} placeholder="Signer's name" aria-label="Signer's name" required />
              <Input type="email" value={form.signerEmail} onChange={set("signerEmail")} placeholder="Signer's email" aria-label="Signer's email" required />
            </div>
            <Button type="submit" disabled={busy}>
              <Send className="h-3.5 w-3.5" /> {busy ? "Sending..." : "Send for signature"}
            </Button>
          </form>
        </Card>
        <Card className="h-fit divide-y divide-black/[0.06] p-2">
          {requests === null ? <p className="p-3 text-xs text-muted-foreground">Loading...</p> : null}
          {requests?.length === 0 ? <p className="p-3 text-xs text-muted-foreground">No documents yet.</p> : null}
          {requests?.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center gap-2 p-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{item.title}</p>
                <p className="truncate text-xs text-muted-foreground">
                  {item.signerName} · {item.signerEmail}
                </p>
              </div>
              <Badge variant={item.status === "signed" ? "success" : item.status === "declined" ? "destructive" : "warning"}>
                {item.status === "sent" ? "waiting" : item.status}
              </Badge>
              <Button size="sm" variant="ghost" onClick={() => copy(item.path)} aria-label="Copy signing link">
                <Copy className="h-3.5 w-3.5" />
              </Button>
              <Button size="sm" variant="ghost" asChild aria-label="Open document">
                <a href={item.path} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </Button>
              {role !== "member" ? (
                <Button size="sm" variant="ghost" onClick={() => remove(item.id)} aria-label="Delete document" className="text-red-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
