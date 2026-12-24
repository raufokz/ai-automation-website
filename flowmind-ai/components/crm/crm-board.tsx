"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Briefcase,
  Building2,
  CalendarClock,
  DollarSign,
  Download,
  Loader2,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  UserRound,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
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
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/dashboard/empty-state";
import { parseCsv, toCsv } from "@/lib/csv";
import { deleteDemoItem, DEMO_STORAGE_KEYS, loadDemoCollection, saveDemoItem } from "@/lib/demo-store";
import { cn, formatCurrency, formatNumber, relativeTime } from "@/lib/utils";
import type { Contact, DealStage } from "@/lib/types";

const STAGES: { id: DealStage; label: string; tone: string; badge: "secondary" | "warning" | "violet" | "success" | "destructive" }[] = [
  { id: "new", label: "New", tone: "border-slate-400/20 bg-slate-500/10 text-slate-300", badge: "secondary" },
  { id: "contacted", label: "Contacted", tone: "border-sky-400/20 bg-sky-500/10 text-sky-300", badge: "warning" },
  { id: "qualified", label: "Qualified", tone: "border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]", badge: "violet" },
  { id: "won", label: "Won", tone: "border-emerald-200 bg-emerald-50 text-emerald-600", badge: "success" },
  { id: "lost", label: "Lost", tone: "border-red-400/20 bg-red-500/10 text-red-300", badge: "destructive" },
];

const STAGE_LABEL = Object.fromEntries(STAGES.map((stage) => [stage.id, stage.label])) as Record<DealStage, string>;
const STAGE_BADGE = Object.fromEntries(STAGES.map((stage) => [stage.id, stage.badge])) as Record<
  DealStage,
  (typeof STAGES)[number]["badge"]
>;

type ContactForm = {
  name: string;
  email: string;
  company: string;
  phone: string;
  stage: DealStage;
  tags: string;
  notes: string;
  value: string;
  source: string;
  followUpAt: string;
};

const EMPTY_FORM: ContactForm = {
  name: "",
  email: "",
  company: "",
  phone: "",
  stage: "new",
  tags: "",
  notes: "",
  value: "",
  source: "Manual",
  followUpAt: "",
};

function toForm(contact: Contact): ContactForm {
  return {
    name: contact.name,
    email: contact.email,
    company: contact.company,
    phone: contact.phone,
    stage: contact.stage,
    tags: contact.tags.join(", "),
    notes: contact.notes,
    value: contact.value ? String(contact.value) : "",
    source: contact.source,
    followUpAt: contact.followUpAt ? contact.followUpAt.slice(0, 16) : "",
  };
}

function scoreTone(score: number) {
  if (score >= 80) return { label: "Hot", variant: "success" as const, bar: "from-emerald-500 to-teal-400" };
  if (score >= 60) return { label: "Warm", variant: "warning" as const, bar: "from-amber-500 to-orange-400" };
  if (score > 0) return { label: "Cold", variant: "secondary" as const, bar: "from-slate-500 to-slate-400" };
  return { label: "Unscored", variant: "outline" as const, bar: "from-slate-600 to-slate-500" };
}

export function CrmBoard({
  initialContacts,
  demo,
  role,
}: {
  initialContacts: Contact[];
  demo: boolean;
  role: "owner" | "admin" | "member";
}) {
  const router = useRouter();
  const [contacts, setContacts] = useState(initialContacts);
  const [tab, setTab] = useState("table");
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<"all" | DealStage>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Contact | null>(null);
  const [form, setForm] = useState<ContactForm>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Contact | null>(null);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [scoringReason, setScoringReason] = useState<{ id: string; reason: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Contact | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeInfo, setUpgradeInfo] = useState<{ required?: number; remaining?: number }>({});

  const canManage = role !== "member";

  useEffect(() => {
    if (demo) setContacts(loadDemoCollection(DEMO_STORAGE_KEYS.contacts, initialContacts));
  }, [demo, initialContacts]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return contacts.filter((contact) => {
      if (stageFilter !== "all" && contact.stage !== stageFilter) return false;
      if (!search) return true;
      return (
        contact.name.toLowerCase().includes(search) ||
        contact.email.toLowerCase().includes(search) ||
        contact.company.toLowerCase().includes(search) ||
        contact.tags.some((tag) => tag.toLowerCase().includes(search))
      );
    });
  }, [contacts, query, stageFilter]);

  const totals = useMemo(() => {
    const open = contacts.filter((contact) => contact.stage !== "lost");
    const won = contacts.filter((contact) => contact.stage === "won");
    const scored = contacts.filter((contact) => contact.score > 0);
    return {
      contacts: contacts.length,
      pipeline: open.reduce((sum, contact) => sum + contact.value, 0),
      wonValue: won.reduce((sum, contact) => sum + contact.value, 0),
      won: won.length,
      averageScore: scored.length ? Math.round(scored.reduce((sum, contact) => sum + contact.score, 0) / scored.length) : 0,
      hot: contacts.filter((contact) => contact.score >= 80).length,
    };
  }, [contacts]);

  const byStage = useMemo(() => {
    const map: Record<DealStage, Contact[]> = { new: [], contacted: [], qualified: [], won: [], lost: [] };
    filtered.forEach((contact) => map[contact.stage].push(contact));
    return map;
  }, [filtered]);

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEdit(contact: Contact) {
    setEditing(contact);
    setForm(toForm(contact));
    setFormOpen(true);
    setDetail(null);
  }

  function update<K extends keyof ContactForm>(key: K, value: ContactForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function saveContact() {
    if (!form.name.trim() || !form.email.trim()) {
      toast.error("Name and email are required");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        company: form.company,
        phone: form.phone,
        stage: form.stage,
        tags: form.tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean)
          .slice(0, 20),
        notes: form.notes,
        value: Number(form.value) || 0,
        source: form.source || "Manual",
        followUpAt: form.followUpAt ? new Date(form.followUpAt).toISOString() : null,
      };

      const response = await fetch(editing ? `/api/contacts/${editing.id}` : "/api/contacts", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not save the contact");

      const saved = json.contact as Contact;
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.contacts, saved);
      setContacts((current) =>
        editing ? current.map((contact) => (contact.id === saved.id ? saved : contact)) : [saved, ...current],
      );
      setFormOpen(false);
      toast.success(editing ? "Contact updated" : "Contact added");
    } catch (error) {
      toast.error("Save failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setSaving(false);
    }
  }

  const fileInput = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);

  function exportContacts() {
    const csv = toCsv([
      ["name", "email", "company", "phone", "stage", "value", "tags", "source", "notes"],
      ...contacts.map((contact) => [
        contact.name,
        contact.email,
        contact.company,
        contact.phone,
        contact.stage,
        contact.value,
        contact.tags.join("; "),
        contact.source,
        contact.notes,
      ]),
    ]);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "contacts.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function importContacts(file: File) {
    const [header, ...rows] = parseCsv(await file.text());
    const columns = (header ?? []).map((name) => name.trim().toLowerCase());
    if (!columns.includes("email")) {
      toast.error("Import failed", { description: 'The first row needs column names, including "email".' });
      return;
    }
    if (rows.length > 500) {
      toast.error("Import failed", { description: "Import at most 500 contacts at a time." });
      return;
    }

    setImporting(true);
    const known = new Set(contacts.map((contact) => contact.email.toLowerCase()));
    const added: Contact[] = [];
    let skipped = 0;
    let problem = "";
    for (const row of rows) {
      const get = (name: string, max: number) => (row[columns.indexOf(name)] ?? "").trim().slice(0, max);
      const email = get("email", 200).toLowerCase();
      if (!email || known.has(email)) {
        skipped += 1;
        continue;
      }
      const stage = get("stage", 20).toLowerCase() as DealStage;
      try {
        const response = await fetch("/api/contacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: get("name", 120) || email.split("@")[0],
            email,
            company: get("company", 160),
            phone: get("phone", 60),
            stage: STAGES.some((item) => item.id === stage) ? stage : "new",
            value: Math.min(100_000_000, Number(get("value", 20).replace(/[^0-9.]/g, "")) || 0),
            tags: get("tags", 400)
              .split(/[;,]/)
              .map((tag) => tag.trim().slice(0, 40))
              .filter(Boolean)
              .slice(0, 20),
            source: get("source", 80) || "CSV import",
            notes: get("notes", 4_000),
          }),
        });
        const json = await response.json();
        if (!response.ok) throw new Error(json.message ?? json.error ?? "Rejected");
        const saved = json.contact as Contact;
        if (demo) saveDemoItem(DEMO_STORAGE_KEYS.contacts, saved);
        added.push(saved);
        known.add(email);
      } catch (error) {
        skipped += 1;
        problem = `${email}: ${error instanceof Error ? error.message : "Rejected"}`;
      }
    }
    setContacts((current) => [...added.reverse(), ...current]);
    setImporting(false);
    toast.success(`Imported ${added.length} contact${added.length === 1 ? "" : "s"}`, {
      description: skipped ? `${skipped} skipped (duplicate or invalid). ${problem}` : undefined,
    });
  }

  async function moveStage(contact: Contact, stage: DealStage) {
    if (contact.stage === stage) return;
    setBusyId(contact.id);
    try {
      const response = await fetch(`/api/contacts/${contact.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ stage }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not move the contact");
      const updated = { ...contact, stage, lastContactedAt: new Date().toISOString() };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.contacts, updated);
      setContacts((current) => current.map((item) => (item.id === contact.id ? updated : item)));
      if (detail?.id === contact.id) setDetail(updated);
      toast.success(`Moved to ${STAGE_LABEL[stage]}`);
    } catch (error) {
      toast.error("Update failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function scoreContact(contact: Contact) {
    setScoringId(contact.id);
    setScoringReason(null);
    try {
      const response = await fetch(`/api/contacts/${contact.id}/score`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contact: {
            name: contact.name,
            email: contact.email,
            company: contact.company,
            value: contact.value,
            stage: contact.stage,
            tags: contact.tags,
            notes: contact.notes,
          },
        }),
      });
      const json = await response.json();
      if (response.status === 402) {
        setUpgradeInfo({ required: json.required, remaining: json.remaining });
        setUpgradeOpen(true);
        return;
      }
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Scoring failed");

      const updated: Contact = { ...contact, score: json.score };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.contacts, updated);
      setContacts((current) => current.map((item) => (item.id === contact.id ? updated : item)));
      setDetail((current) => (current?.id === contact.id ? updated : current));
      setScoringReason({ id: contact.id, reason: json.reason });
      toast.success(`Lead scored ${json.score}/100`, {
        description: `${json.creditsUsed} credits used${json.demo ? " · demo scoring" : ""}. ${json.reason}`,
      });
      router.refresh();
    } catch (error) {
      toast.error("Scoring failed", {
        description: error instanceof Error ? error.message : "Nothing was scored or charged.",
      });
    } finally {
      setScoringId(null);
    }
  }

  async function deleteContact() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/contacts/${deleteTarget.id}`, { method: "DELETE" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not delete the contact");
      if (demo) deleteDemoItem(DEMO_STORAGE_KEYS.contacts, deleteTarget.id);
      setContacts((current) => current.filter((contact) => contact.id !== deleteTarget.id));
      setDetail(null);
      setDeleteTarget(null);
      toast.success("Contact deleted");
    } catch (error) {
      toast.error("Delete failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="CRM"
        description="Every lead, deal value and next step in one place. AI lead scoring costs 2 credits and updates the score after it runs."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) void importContacts(file);
              }}
            />
            <Button size="sm" variant="outline" onClick={() => fileInput.current?.click()} disabled={!canManage || importing}>
              {importing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} Import CSV
            </Button>
            <Button size="sm" variant="outline" onClick={exportContacts} disabled={!contacts.length}>
              <Download className="h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={openCreate} disabled={!canManage}>
              <Plus className="h-3.5 w-3.5" /> Add contact
            </Button>
          </div>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
            <Users className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Contacts</p>
            <p className="text-lg font-semibold">{totals.contacts}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]">
            <TrendingUp className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Open pipeline</p>
            <p className="text-lg font-semibold">{formatCurrency(totals.pipeline)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <DollarSign className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Won revenue</p>
            <p className="text-lg font-semibold">{formatCurrency(totals.wonValue)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-amber-400/20 bg-amber-500/10 text-amber-300">
            <Target className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Hot leads</p>
            <p className="text-lg font-semibold">
              {totals.hot}
              <span className="ml-1 text-[10px] font-normal text-muted-foreground">avg {totals.averageScore}</span>
            </p>
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search contacts, companies or tags…"
            className="h-9 border-0 bg-transparent pl-8 text-xs focus-visible:ring-0"
          />
        </div>
        <select
          value={stageFilter}
          onChange={(event) => setStageFilter(event.target.value as "all" | DealStage)}
          className="h-8 rounded-lg border border-black/[0.08] bg-white px-2 text-[11px] focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        >
          <option value="all">All stages</option>
          {STAGES.map((stage) => (
            <option key={stage.id} value={stage.id}>
              {stage.label}
            </option>
          ))}
        </select>
      </div>

      {demo && (
        <p className="text-[10px] text-muted-foreground">
          Demo mode: contacts, stage changes and lead scores persist in this browser. AI scoring is simulated for 2 credits
          per contact.
        </p>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="table">
            <UserRound /> Contacts
          </TabsTrigger>
          <TabsTrigger value="pipeline">
            <Briefcase /> Pipeline
          </TabsTrigger>
        </TabsList>

        <TabsContent value="table">
          {filtered.length === 0 ? (
            <EmptyState
              icon={Users}
              title={query || stageFilter !== "all" ? "No matching contacts" : "No contacts yet"}
              description={
                query || stageFilter !== "all"
                  ? "Try a different search or stage filter."
                  : "Add your first lead and let AI score it against your ideal customer profile."
              }
              action={query || stageFilter !== "all" ? undefined : "Add contact"}
              href={query || stageFilter !== "all" ? undefined : "/dashboard/crm"}
            />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Contact</TableHead>
                    <TableHead className="hidden lg:table-cell">Stage</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Value</TableHead>
                    <TableHead className="hidden text-center md:table-cell">AI score</TableHead>
                    <TableHead className="hidden lg:table-cell">Follow-up</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((contact) => {
                    const tone = scoreTone(contact.score);
                    return (
                      <TableRow key={contact.id}>
                        <TableCell>
                          <button onClick={() => setDetail(contact)} className="group flex items-center gap-2.5 text-left">
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#3f7bf7]/12 to-[#8383eb]/[0.06] text-[10px] font-semibold text-[#187adc]">
                              {contact.name
                                .split(" ")
                                .map((part) => part[0])
                                .slice(0, 2)
                                .join("")}
                            </span>
                            <span className="min-w-0">
                              <span className="block truncate text-xs font-medium group-hover:text-[#187adc]">
                                {contact.name}
                              </span>
                              <span className="block truncate text-[10px] text-muted-foreground">
                                {contact.company || contact.email}
                              </span>
                            </span>
                          </button>
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          <Badge variant={STAGE_BADGE[contact.stage]}>{STAGE_LABEL[contact.stage]}</Badge>
                        </TableCell>
                        <TableCell className="hidden text-right text-[11px] font-medium sm:table-cell">
                          {formatCurrency(contact.value)}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <div className="mx-auto w-20">
                            <div className="flex items-center justify-between text-[9px]">
                              <span className={cn(contact.score >= 80 ? "text-emerald-600" : "text-muted-foreground")}>
                                {contact.score || "—"}
                              </span>
                              <span className="text-muted-foreground">{tone.label}</span>
                            </div>
                            <Progress value={contact.score} className="mt-1 h-1" />
                          </div>
                        </TableCell>
                        <TableCell className="hidden text-[10px] text-muted-foreground lg:table-cell">
                          {contact.followUpAt ? (
                            <span className={new Date(contact.followUpAt) < new Date() ? "text-amber-300" : ""}>
                              {new Date(contact.followUpAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}
                            </span>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Contact actions">
                                {busyId === contact.id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                )}
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-[200px]">
                              <DropdownMenuItem onClick={() => setDetail(contact)}>
                                <UserRound className="h-4 w-4" /> View contact
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => openEdit(contact)} disabled={!canManage}>
                                <Pencil className="h-4 w-4" /> Edit
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => scoreContact(contact)} disabled={scoringId === contact.id}>
                                <Sparkles className="h-4 w-4" /> AI score · 2 credits
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {STAGES.filter((stage) => stage.id !== contact.stage).map((stage) => (
                                <DropdownMenuItem key={stage.id} onClick={() => moveStage(contact, stage.id)}>
                                  Move to {stage.label}
                                </DropdownMenuItem>
                              ))}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeleteTarget(contact)}
                                className="text-red-300 focus:text-red-200"
                                disabled={!canManage}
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

        <TabsContent value="pipeline">
          <div className="grid gap-3 lg:grid-cols-5">
            {STAGES.map((stage) => {
              const stageContacts = byStage[stage.id];
              const stageValue = stageContacts.reduce((sum, contact) => sum + contact.value, 0);
              return (
                <div key={stage.id} className="rounded-2xl border border-black/[0.06] bg-[#fbfbfc] p-2.5">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-center gap-1.5">
                      <span className={cn("h-1.5 w-1.5 rounded-full", stage.tone.split(" ")[0].replace("border", "bg"))} />
                      <span className="text-[11px] font-semibold">{stage.label}</span>
                      <span className="text-[9px] text-muted-foreground">{stageContacts.length}</span>
                    </div>
                    <span className="text-[9px] text-muted-foreground">{formatCurrency(stageValue)}</span>
                  </div>
                  <div className="mt-2 space-y-2">
                    {stageContacts.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-black/[0.06] px-2 py-5 text-center text-[9px] text-muted-foreground/60">
                        No contacts
                      </p>
                    ) : (
                      stageContacts.map((contact) => (
                        <button
                          key={contact.id}
                          onClick={() => setDetail(contact)}
                          className="w-full rounded-xl border border-black/[0.06] bg-white p-2.5 text-left transition-colors hover:border-[#3f7bf7]/25"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <p className="truncate text-[11px] font-medium">{contact.name}</p>
                            <span className="shrink-0 text-[9px] text-muted-foreground">{contact.score || "—"}</span>
                          </div>
                          <p className="mt-0.5 truncate text-[9px] text-muted-foreground">{contact.company}</p>
                          <div className="mt-1.5 flex items-center justify-between">
                            <span className="text-[10px] font-medium text-[#187adc]">{formatCurrency(contact.value)}</span>
                            {contact.followUpAt ? (
                              <CalendarClock className="h-2.5 w-2.5 text-muted-foreground" />
                            ) : null}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </TabsContent>
      </Tabs>

      {/* Create / edit */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit contact" : "Add a contact"}</DialogTitle>
            <DialogDescription>
              Track the deal, the value and the next step. AI scoring uses these fields plus your notes.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-name">
                Full name
              </label>
              <Input id="contact-name" value={form.name} onChange={(event) => update("name", event.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-email">
                Email
              </label>
              <Input id="contact-email" type="email" value={form.email} onChange={(event) => update("email", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-company">
                Company
              </label>
              <Input id="contact-company" value={form.company} onChange={(event) => update("company", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-phone">
                Phone
              </label>
              <Input id="contact-phone" value={form.phone} onChange={(event) => update("phone", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-value">
                Deal value (USD)
              </label>
              <Input
                id="contact-value"
                type="number"
                min={0}
                value={form.value}
                onChange={(event) => update("value", event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-stage">
                Stage
              </label>
              <select
                id="contact-stage"
                value={form.stage}
                onChange={(event) => update("stage", event.target.value as DealStage)}
                className="h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {STAGES.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-source">
                Source
              </label>
              <Input id="contact-source" value={form.source} onChange={(event) => update("source", event.target.value)} />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-followup">
                Follow-up
              </label>
              <Input
                id="contact-followup"
                type="datetime-local"
                value={form.followUpAt}
                onChange={(event) => update("followUpAt", event.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-tags">
                Tags <span className="font-normal text-muted-foreground/60">(comma separated)</span>
              </label>
              <Input
                id="contact-tags"
                value={form.tags}
                onChange={(event) => update("tags", event.target.value)}
                placeholder="Enterprise, Demo booked"
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="contact-notes">
                Notes
              </label>
              <Textarea
                id="contact-notes"
                value={form.notes}
                onChange={(event) => update("notes", event.target.value)}
                rows={4}
                placeholder="Context, blockers, next steps…"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={saveContact} disabled={saving}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {editing ? "Save changes" : "Add contact"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Contact detail */}
      <Dialog open={Boolean(detail)} onOpenChange={(open) => (!open ? setDetail(null) : null)}>
        <DialogContent className="max-h-[92vh] max-w-xl overflow-y-auto scrollbar-thin">
          {detail ? (
            <>
              <DialogHeader>
                <div className="flex items-start gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-[#3f7bf7]/15 to-[#8383eb]/[0.08] text-xs font-semibold text-[#187adc]">
                    {detail.name
                      .split(" ")
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <DialogTitle>{detail.name}</DialogTitle>
                    <DialogDescription>
                      {detail.company || "No company"} · added {relativeTime(detail.createdAt)}
                    </DialogDescription>
                  </div>
                  <Badge variant={STAGE_BADGE[detail.stage]}>{STAGE_LABEL[detail.stage]}</Badge>
                </div>
              </DialogHeader>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 text-center">
                  <p className="text-sm font-semibold">{formatCurrency(detail.value)}</p>
                  <p className="text-[9px] text-muted-foreground">deal value</p>
                </div>
                <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 text-center">
                  <p className="text-sm font-semibold">{detail.score || "—"}</p>
                  <p className="text-[9px] text-muted-foreground">AI score</p>
                </div>
                <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 text-center">
                  <p className="text-sm font-semibold">
                    {detail.followUpAt ? new Date(detail.followUpAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : "—"}
                  </p>
                  <p className="text-[9px] text-muted-foreground">follow-up</p>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Mail className="h-3.5 w-3.5" /> <a className="hover:text-[#1f2a47]" href={`mailto:${detail.email}`}>{detail.email}</a>
                </p>
                {detail.phone ? (
                  <p className="flex items-center gap-2 text-muted-foreground">
                    <Phone className="h-3.5 w-3.5" /> {detail.phone}
                  </p>
                ) : null}
                <p className="flex items-center gap-2 text-muted-foreground">
                  <Building2 className="h-3.5 w-3.5" /> {detail.company || "No company"} · {detail.source || "Unknown source"}
                </p>
              </div>

              {detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.tags.map((tag) => (
                    <Badge key={tag} variant="outline">
                      {tag}
                    </Badge>
                  ))}
                </div>
              )}

              {detail.notes ? (
                <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Notes</p>
                  <p className="mt-1.5 whitespace-pre-wrap text-[11px] leading-relaxed">{detail.notes}</p>
                </div>
              ) : null}

              {scoringReason?.id === detail.id && (
                <div className="rounded-xl border border-[#3f7bf7]/15 bg-[#3f7bf7]/[0.05] p-3 text-[10px] leading-relaxed text-[#1f2a47]">
                  <p className="font-medium text-[#187adc]">AI scoring rationale</p>
                  <p className="mt-1">{scoringReason.reason}</p>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" onClick={() => scoreContact(detail)} disabled={scoringId === detail.id}>
                  {scoringId === detail.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  AI score · 2 credits
                </Button>
                <Button size="sm" variant="outline" onClick={() => openEdit(detail)} disabled={!canManage}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm" variant="ghost">
                      Move stage <ArrowUpRight className="h-3 w-3" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {STAGES.filter((stage) => stage.id !== detail.stage).map((stage) => (
                      <DropdownMenuItem key={stage.id} onClick={() => moveStage(detail, stage.id)}>
                        Move to {stage.label}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  size="sm"
                  variant="ghost"
                  className="ml-auto text-red-300 hover:text-red-200"
                  onClick={() => setDeleteTarget(detail)}
                  disabled={!canManage}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <UpgradeDialog
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        actionLabel="AI lead score"
        required={upgradeInfo.required}
        remaining={upgradeInfo.remaining}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => (!open ? setDeleteTarget(null) : null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              This removes the contact and its notes from the workspace. Campaign delivery history is kept for auditing.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={deleteContact}
              disabled={deleting}
              className="bg-red-500/90 text-white shadow-none hover:bg-red-500"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete contact
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
