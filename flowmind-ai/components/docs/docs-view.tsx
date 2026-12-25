"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, Eye, FilePlus2, FileText, Link2, Pencil, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Markdown } from "@/components/docs/markdown";
import { DictateButton } from "@/components/studio/dictate-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { cn, copyToClipboard } from "@/lib/utils";

interface Node {
  id: string;
  parentId: string | null;
  title: string;
}

interface Doc {
  id: string;
  title: string;
  content: string;
  shareToken: string | null;
}

const AI_ACTIONS = [
  ["continue", "Continue writing"],
  ["improve", "Improve writing"],
  ["summarize", "Summarize"],
  ["outline", "Make an outline"],
  ["translate", "Translate (English ⇄ Urdu)"],
] as const;

export function DocsView() {
  const [nodes, setNodes] = useState<Node[] | null>(null);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [search, setSearch] = useState("");
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState<"saved" | "saving" | "error">("saved");
  const [thinking, setThinking] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const pending = useRef<{ id: string; title: string; content: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const loadTree = useCallback(async () => {
    try {
      const data = await api<{ docs: Node[] }>(`/api/docs?q=${encodeURIComponent(search)}`);
      setNodes(data.docs);
    } catch (error) {
      setNodes([]);
      toast.error((error as Error).message);
    }
  }, [search]);

  useEffect(() => {
    const wait = window.setTimeout(loadTree, 250);
    return () => window.clearTimeout(wait);
  }, [loadTree]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const change = pending.current;
    if (!change) return;
    pending.current = null;
    setSaving("saving");
    try {
      await api(`/api/docs/${change.id}`, "PATCH", { title: change.title, content: change.content });
      setSaving("saved");
      setNodes((current) => current?.map((node) => (node.id === change.id ? { ...node, title: change.title || "Untitled" } : node)) ?? null);
    } catch (error) {
      pending.current = change;
      setSaving("error");
      toast.error((error as Error).message);
    }
  }, []);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pending.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      void flush();
    };
  }, [flush]);

  function edit(patch: Partial<Doc>) {
    setDoc((current) => {
      if (!current) return current;
      const next = { ...current, ...patch };
      pending.current = { id: next.id, title: next.title, content: next.content };
      return next;
    });
    setSaving("saving");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 900);
  }

  async function open(id: string) {
    await flush();
    try {
      const data = await api<{ doc: Doc }>(`/api/docs/${id}`);
      setDoc(data.doc);
      setPreview(false);
      setSaving("saved");
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function create(parentId: string | null) {
    try {
      const data = await api<{ id: string }>("/api/docs", "POST", { title: "Untitled", parentId });
      await loadTree();
      await open(data.id);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function remove() {
    if (!doc || !window.confirm(`Delete "${doc.title}"? Its sub-pages are kept.`)) return;
    pending.current = null;
    await api(`/api/docs/${doc.id}`, "DELETE").catch((error) => toast.error(error.message));
    setDoc(null);
    await loadTree();
  }

  async function share() {
    if (!doc) return;
    try {
      if (doc.shareToken && window.confirm("This page is public. Press OK to stop sharing, or Cancel to copy the link.")) {
        await api(`/api/docs/${doc.id}`, "PATCH", { shared: false });
        setDoc({ ...doc, shareToken: null });
        toast.success("Sharing turned off");
        return;
      }
      let token = doc.shareToken;
      if (!token) {
        await flush();
        token = (await api<{ shareToken: string }>(`/api/docs/${doc.id}`, "PATCH", { shared: true })).shareToken;
        setDoc({ ...doc, shareToken: token });
      }
      await copyToClipboard(`${window.location.origin}/d/${token}`);
      toast.success("Public link copied. Anyone with it can read this page.");
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function assist(action: string) {
    if (!doc) return;
    const field = area.current;
    const from = field?.selectionStart ?? 0;
    const to = field?.selectionEnd ?? 0;
    const selected = doc.content.slice(from, to);
    const text = (selected || doc.content || doc.title).slice(-20_000);
    const docId = doc.id;
    setThinking(true);
    try {
      const data = await api<{ text: string }>("/api/docs/ai", "POST", { action, text });
      setDoc((current) => {
        if (!current || current.id !== docId) return current;
        // Rewrites replace the selection; everything else is added after the text.
        const replace = (action === "improve" || action === "translate") && selected && current.content.slice(from, to) === selected;
        const content = replace
          ? `${current.content.slice(0, from)}${data.text}${current.content.slice(to)}`
          : `${current.content}${current.content ? "\n\n" : ""}${data.text}`;
        pending.current = { id: current.id, title: current.title, content };
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, 900);
        return { ...current, content };
      });
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setThinking(false);
    }
  }

  function download() {
    if (!doc) return;
    const url = URL.createObjectURL(new Blob([`# ${doc.title}\n\n${doc.content}`], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${doc.title || "page"}.md`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const ids = new Set(nodes?.map((node) => node.id));
  const tree = (parentId: string | null, depth: number): React.ReactNode =>
    depth > 6
      ? null
      : (nodes ?? [])
          .filter((node) => (parentId === null ? !node.parentId || !ids.has(node.parentId) : node.parentId === parentId))
          .map((node) => (
            <div key={node.id}>
              <button
                type="button"
                onClick={() => open(node.id)}
                style={{ paddingLeft: 10 + depth * 14 }}
                className={cn("flex w-full items-center gap-2 py-1.5 pr-2 text-left text-xs hover:bg-black/[0.03]", node.id === doc?.id && "bg-[#3f7bf7]/[0.08] font-semibold")}
              >
                <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="truncate">{node.title}</span>
              </button>
              {tree(node.id, depth + 1)}
            </div>
          ));

  return (
    <div>
      <PageHeader
        title="Docs"
        description="Team pages in Markdown, with sub-pages, AI help, dictation and public links."
        actions={
          <Button size="sm" onClick={() => create(null)}>
            <FilePlus2 className="h-3.5 w-3.5" /> New page
          </Button>
        }
      />
      <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
        <Card className="max-h-[75vh] overflow-y-auto py-2">
          <div className="px-2 pb-2">
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search pages…" className="h-8 text-xs" />
          </div>
          {nodes?.length === 0 ? <p className="px-3 py-2 text-xs text-slate-500">{search ? "No match." : "No pages yet."}</p> : null}
          {tree(null, 0)}
        </Card>

        <Card className="min-h-[60vh] p-4">
          {!doc ? (
            <p className="py-20 text-center text-xs text-slate-500">Choose a page or create one.</p>
          ) : (
            <div className="space-y-3">
              <input
                aria-label="Page title"
                value={doc.title}
                onChange={(event) => edit({ title: event.target.value })}
                className="w-full bg-transparent text-xl font-semibold text-[#1f2a47] outline-none"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setPreview(!preview)}>
                  {preview ? <Pencil className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                  {preview ? "Edit" : "Preview"}
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="outline" disabled={thinking}>
                      <Sparkles className="h-3.5 w-3.5" /> {thinking ? "Working…" : "AI"}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent>
                    {AI_ACTIONS.map(([key, label]) => (
                      <DropdownMenuItem key={key} onSelect={() => void assist(key)}>
                        {label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DictateButton onText={(text) => edit({ content: `${area.current?.value ?? doc.content} ${text}`.trimStart() })} />
                <Button size="sm" variant="ghost" onClick={() => create(doc.id)}>
                  <FilePlus2 className="h-3.5 w-3.5" /> Sub-page
                </Button>
                <Button size="sm" variant="ghost" onClick={share}>
                  <Link2 className="h-3.5 w-3.5" /> {doc.shareToken ? "Shared" : "Share"}
                </Button>
                <Button size="sm" variant="ghost" onClick={download}>
                  <Download className="h-3.5 w-3.5" /> .md
                </Button>
                <Button size="sm" variant="ghost" onClick={remove} aria-label="Delete page">
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
                <span className={cn("ml-auto text-[10px]", saving === "error" ? "text-red-600" : "text-slate-400")}>
                  {saving === "saved" ? "Saved" : saving === "saving" ? "Saving…" : "Not saved"}
                </span>
              </div>
              {preview ? (
                <Markdown source={doc.content} />
              ) : (
                <textarea
                  ref={area}
                  aria-label="Page content"
                  value={doc.content}
                  onChange={(event) => edit({ content: event.target.value })}
                  placeholder={"Write here. # heading, - list, - [ ] to-do, **bold**, [link](https://…)"}
                  className="min-h-[50vh] w-full resize-y rounded-xl border border-black/[0.07] p-3 font-mono text-[13px] leading-relaxed outline-none focus:border-[#3f7bf7]/50"
                />
              )}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
