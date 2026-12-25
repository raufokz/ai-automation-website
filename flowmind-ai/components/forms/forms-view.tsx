"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Download, ExternalLink, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { toCsv } from "@/lib/csv";
import { FIELD_TYPES, type FieldType, type FormField } from "@/lib/forms";
import { cn } from "@/lib/utils";

interface Form {
  id?: string;
  slug?: string;
  title: string;
  description: string;
  fields: FormField[];
  thanks: string;
  addToCrm: boolean;
  notify: boolean;
  workflowId: string | null;
  active: boolean;
  responses?: number;
}

const TYPE_LABELS: Record<FieldType, string> = {
  text: "Short text",
  email: "Email",
  textarea: "Long text",
  number: "Number",
  select: "Choice",
  checkbox: "Checkbox",
  rating: "Rating 1-5",
};

const newId = () => Math.random().toString(36).slice(2, 10);
const field = (label: string, type: FieldType, required = false): FormField => ({ id: newId(), label, type, required, options: [] });
const blank = (): Form => ({
  title: "Contact us",
  description: "",
  fields: [field("Name", "text", true), field("Email", "email", true), field("Message", "textarea")],
  thanks: "Thank you. Your response was received.",
  addToCrm: true,
  notify: true,
  workflowId: null,
  active: true,
});

export function FormsView() {
  const [forms, setForms] = useState<Form[] | null>(null);
  const [draft, setDraft] = useState<Form | null>(null);
  const [tab, setTab] = useState<"build" | "responses">("build");
  const [responses, setResponses] = useState<{ id: string; values: Record<string, string>; at: string }[]>([]);
  const [workflows, setWorkflows] = useState<{ id: string; name: string; status: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api("/api/forms");
      setForms(data.forms);
      return data.forms as Form[];
    } catch (error) {
      toast.error((error as Error).message);
      return [];
    }
  }, []);

  useEffect(() => {
    void load();
    api("/api/workflows")
      .then((data) => setWorkflows(data.workflows ?? []))
      .catch(() => {});
  }, [load]);

  async function showResponses(form: Form) {
    setTab("responses");
    try {
      setResponses((await api(`/api/forms/${form.id}`)).responses);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function save() {
    if (!draft) return;
    setBusy(true);
    try {
      const body = { ...draft, fields: draft.fields.map((f) => ({ ...f, options: f.options.map((o) => o.trim()).filter(Boolean) })) };
      const data = draft.id ? await api(`/api/forms/${draft.id}`, "PATCH", body) : await api("/api/forms", "POST", body);
      const list = await load();
      setDraft(list.find((item) => item.id === (draft.id ?? data.id)) ?? null);
      toast.success("Form saved");
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!draft?.id || !window.confirm("Delete this form and all its responses?")) return;
    await api(`/api/forms/${draft.id}`, "DELETE").catch((error) => toast.error((error as Error).message));
    setDraft(null);
    void load();
  }

  function download() {
    if (!draft) return;
    const csv = toCsv([
      ["Submitted", ...draft.fields.map((f) => f.label)],
      ...responses.map((row) => [row.at, ...draft.fields.map((f) => row.values[f.id] ?? "")]),
    ]);
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv" }));
    link.download = `${draft.slug}-responses.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  }

  const patch = (changes: Partial<Form>) => setDraft((current) => (current ? { ...current, ...changes } : current));
  const patchField = (id: string, changes: Partial<FormField>) =>
    patch({ fields: draft!.fields.map((f) => (f.id === id ? { ...f, ...changes } : f)) });
  const url = draft?.slug && typeof window !== "undefined" ? `${window.location.origin}/f/${draft.slug}` : "";

  return (
    <div>
      <PageHeader
        title="Forms"
        description="Forms and surveys with a public link. Answers can go to your CRM, your email and a workflow."
        actions={
          <Button size="sm" onClick={() => (setDraft(blank()), setTab("build"))}>
            <Plus className="h-3.5 w-3.5" /> New form
          </Button>
        }
      />
      <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
        <Card className="h-fit space-y-1 p-2">
          {forms === null ? <p className="p-2 text-xs text-muted-foreground">Loading...</p> : null}
          {forms?.length === 0 ? <p className="p-2 text-xs text-muted-foreground">No forms yet.</p> : null}
          {forms?.map((form) => (
            <button
              key={form.id}
              onClick={() => (setDraft(form), setTab("build"))}
              className={cn("flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-left text-xs", draft?.id === form.id && "bg-[#3f7bf7]/[0.08]")}
            >
              <span className="truncate">{form.title}</span>
              <Badge variant={form.active ? "secondary" : "outline"}>{form.responses}</Badge>
            </button>
          ))}
        </Card>

        {!draft ? (
          <Card className="p-6 text-sm text-muted-foreground">Choose a form, or create a new one.</Card>
        ) : (
          <Card className="space-y-4 p-4">
            {draft.id ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant={tab === "build" ? "default" : "outline"} onClick={() => setTab("build")}>
                  Questions
                </Button>
                <Button size="sm" variant={tab === "responses" ? "default" : "outline"} onClick={() => showResponses(draft)}>
                  Responses
                </Button>
                <span className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success("Link copied"))}>
                    <Copy className="h-3.5 w-3.5" /> Copy link
                  </Button>
                  <Button size="sm" variant="outline" asChild>
                    <a href={url} target="_blank" rel="noreferrer">
                      <ExternalLink className="h-3.5 w-3.5" /> Open
                    </a>
                  </Button>
                </span>
              </div>
            ) : null}

            {tab === "responses" && draft.id ? (
              <div className="space-y-3">
                <Button size="sm" variant="outline" onClick={download} disabled={!responses.length}>
                  <Download className="h-3.5 w-3.5" /> Download CSV
                </Button>
                {responses.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No responses yet. Share the link to collect them.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b text-left">
                          <th className="p-2">When (UTC)</th>
                          {draft.fields.map((f) => (
                            <th key={f.id} className="p-2">
                              {f.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {responses.map((row) => (
                          <tr key={row.id} className="border-b align-top">
                            <td className="whitespace-nowrap p-2 text-muted-foreground">{row.at.slice(0, 16)}</td>
                            {draft.fields.map((f) => (
                              <td key={f.id} className="max-w-[260px] whitespace-pre-wrap break-words p-2">
                                {row.values[f.id]}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <Input value={draft.title} onChange={(e) => patch({ title: e.target.value })} placeholder="Form title" aria-label="Form title" />
                <Textarea value={draft.description} onChange={(e) => patch({ description: e.target.value })} placeholder="Description (optional)" rows={2} />
                {draft.fields.map((f) => (
                  <div key={f.id} className="space-y-2 rounded-xl border border-black/[0.07] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input value={f.label} onChange={(e) => patchField(f.id, { label: e.target.value })} className="min-w-[180px] flex-1" aria-label="Question" />
                      <select
                        value={f.type}
                        onChange={(e) => patchField(f.id, { type: e.target.value as FieldType })}
                        aria-label="Answer type"
                        className="h-10 rounded-xl border border-black/[0.1] bg-white px-2 text-xs"
                      >
                        {FIELD_TYPES.map((type) => (
                          <option key={type} value={type}>
                            {TYPE_LABELS[type]}
                          </option>
                        ))}
                      </select>
                      <label className="flex items-center gap-1 text-xs">
                        <input type="checkbox" checked={f.required} onChange={(e) => patchField(f.id, { required: e.target.checked })} /> Required
                      </label>
                      <Button size="sm" variant="ghost" aria-label="Remove question" onClick={() => patch({ fields: draft.fields.filter((x) => x.id !== f.id) })}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    {f.type === "select" ? (
                      <Textarea
                        value={f.options.join("\n")}
                        onChange={(e) => patchField(f.id, { options: e.target.value.split("\n") })}
                        placeholder="One choice per line"
                        rows={3}
                      />
                    ) : null}
                  </div>
                ))}
                <Button size="sm" variant="outline" onClick={() => patch({ fields: [...draft.fields, field("New question", "text")] })}>
                  <Plus className="h-3.5 w-3.5" /> Add question
                </Button>
                <Input value={draft.thanks} onChange={(e) => patch({ thanks: e.target.value })} aria-label="Thank you message" />
                <div className="flex flex-wrap gap-4 text-xs">
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={draft.addToCrm} onChange={(e) => patch({ addToCrm: e.target.checked })} /> Add email answers to CRM
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={draft.notify} onChange={(e) => patch({ notify: e.target.checked })} /> Email me each response
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input type="checkbox" checked={draft.active} onChange={(e) => patch({ active: e.target.checked })} /> Accepting responses
                  </label>
                </div>
                <label className="block text-xs">
                  Run a workflow on each response (active workflows only)
                  <select
                    value={draft.workflowId ?? ""}
                    onChange={(e) => patch({ workflowId: e.target.value || null })}
                    className="mt-1 block h-10 w-full rounded-xl border border-black/[0.1] bg-white px-2 text-xs"
                  >
                    <option value="">None</option>
                    {workflows.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.status})
                      </option>
                    ))}
                  </select>
                </label>
                <div className="flex justify-between">
                  <Button onClick={save} disabled={busy}>
                    {busy ? "Saving..." : "Save form"}
                  </Button>
                  {draft.id ? (
                    <Button variant="ghost" onClick={remove} className="text-red-500">
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </Button>
                  ) : null}
                </div>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}
