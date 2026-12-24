"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BarChart3,
  Copy,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Workflow as WorkflowIcon,
  Zap,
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
import {
  deleteDemoWorkflow,
  loadDemoWorkflows,
  saveDemoWorkflow,
} from "@/lib/demo-workflow-store";
import { cn, formatCompact, formatNumber, relativeTime } from "@/lib/utils";
import type { Workflow, WorkflowStatus } from "@/lib/types";

interface TemplateSummary {
  id: string;
  name: string;
  description: string;
  category: "blank" | "sales" | "support" | "ops";
  nodeCount: number;
  aiNodeCount: number;
}

const STATUS_VARIANT: Record<WorkflowStatus, "success" | "warning" | "secondary"> = {
  active: "success",
  paused: "warning",
  draft: "secondary",
};

const templateIcons = {
  blank: Sparkles,
  sales: WorkflowIcon,
  support: MessageSquare,
  ops: BarChart3,
};

const filters: { id: "all" | WorkflowStatus; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "draft", label: "Draft" },
  { id: "paused", label: "Paused" },
];

export function WorkflowList({
  initialWorkflows,
  demo,
  planName,
  workflowLimit,
  templates,
  openNew,
}: {
  initialWorkflows: Workflow[];
  demo: boolean;
  planName: string;
  workflowLimit: number | null;
  templates: TemplateSummary[];
  openNew: boolean;
}) {
  const router = useRouter();
  const [workflows, setWorkflows] = useState(initialWorkflows);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | WorkflowStatus>("all");
  const [createOpen, setCreateOpen] = useState(openNew);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? "blank");
  const [creating, setCreating] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Workflow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Merge browser-local demo workflows (created/edited/deleted in this
  // browser) over the seeded server data.
  useEffect(() => {
    if (demo) setWorkflows(loadDemoWorkflows(initialWorkflows));
  }, [demo, initialWorkflows]);

  useEffect(() => {
    if (openNew) setCreateOpen(true);
  }, [openNew]);

  const counts = useMemo(() => {
    const base = { all: workflows.length, active: 0, draft: 0, paused: 0 };
    workflows.forEach((workflow) => {
      base[workflow.status] += 1;
    });
    return base;
  }, [workflows]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    return workflows.filter((workflow) => {
      if (filter !== "all" && workflow.status !== filter) return false;
      if (!search) return true;
      return (
        workflow.name.toLowerCase().includes(search) ||
        workflow.description.toLowerCase().includes(search)
      );
    });
  }, [filter, query, workflows]);

  const totals = useMemo(
    () => ({
      runs: workflows.reduce((sum, workflow) => sum + workflow.runCount, 0),
      credits: workflows.reduce((sum, workflow) => sum + workflow.creditsUsed, 0),
      nodes: workflows.reduce((sum, workflow) => sum + workflow.definition.nodes.length, 0),
    }),
    [workflows],
  );

  function closeCreate(open: boolean) {
    setCreateOpen(open);
    if (!open && openNew) router.replace("/dashboard/workflows");
  }

  async function createWorkflow() {
    if (!name.trim()) {
      toast.error("Give your workflow a name first");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description,
          templateId,
          status: "draft",
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not create workflow");

      const created = json.workflow as Workflow;
      if (demo) saveDemoWorkflow(created);
      setWorkflows((current) => [created, ...current]);
      setCreateOpen(false);
      setName("");
      setDescription("");
      setTemplateId(templates[0]?.id ?? "blank");
      toast.success("Workflow created", { description: "Configure the steps and press run when ready." });
      router.push(`/dashboard/workflows/${created.id}`);
    } catch (error) {
      toast.error("Create failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setCreating(false);
    }
  }

  async function toggleStatus(workflow: Workflow) {
    const nextStatus: WorkflowStatus = workflow.status === "active" ? "paused" : "active";
    setBusyId(workflow.id);
    try {
      const response = await fetch(`/api/workflows/${workflow.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not update workflow");

      const updated = { ...workflow, status: nextStatus, updatedAt: new Date().toISOString() };
      if (demo) saveDemoWorkflow(updated);
      setWorkflows((current) => current.map((item) => (item.id === workflow.id ? updated : item)));
      toast.success(nextStatus === "active" ? "Workflow activated" : "Workflow paused");
    } catch (error) {
      toast.error("Update failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function duplicateWorkflow(workflow: Workflow) {
    setBusyId(workflow.id);
    try {
      const response = await fetch("/api/workflows", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: `${workflow.name} copy`,
          description: workflow.description,
          status: "draft",
          definition: workflow.definition,
        }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not duplicate workflow");
      const copy = json.workflow as Workflow;
      if (demo) saveDemoWorkflow(copy);
      setWorkflows((current) => [copy, ...current]);
      toast.success("Workflow duplicated");
    } catch (error) {
      toast.error("Duplicate failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function deleteWorkflow() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/workflows/${deleteTarget.id}`, { method: "DELETE" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not delete workflow");
      if (demo) deleteDemoWorkflow(deleteTarget.id);
      setWorkflows((current) => current.filter((item) => item.id !== deleteTarget.id));
      toast.success("Workflow deleted");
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
        title="Workflows"
        description="Build AI automations on a visual canvas, then run them on a schedule, webhook or form submission."
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> New workflow
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
            <WorkflowIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Workflows</p>
            <p className="text-lg font-semibold">
              {counts.all}
              <span className="text-xs font-normal text-muted-foreground"> / {workflowLimit ?? "∞"}</span>
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <Play className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Active</p>
            <p className="text-lg font-semibold">{counts.active}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
            <BarChart3 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total runs</p>
            <p className="text-lg font-semibold">{formatCompact(totals.runs)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Credits used</p>
            <p className="text-lg font-semibold">{formatNumber(totals.credits)}</p>
          </div>
        </Card>
      </div>

      <div className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search workflows…"
            className="h-9 border-0 bg-transparent pl-8 text-xs focus-visible:ring-0"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1">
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
          Demo mode: workflows you create or edit are stored in this browser only. Connect MySQL to persist
          them to your workspace.
        </p>
      )}

      {filtered.length === 0 ? (
        <EmptyState
          icon={WorkflowIcon}
          title={query ? "No matching workflows" : "No workflows yet"}
          description={
            query
              ? "Try a different search or status filter."
              : "Start from a template or a blank canvas and connect your first AI step."
          }
          action={query ? undefined : "Create a workflow"}
          href={query ? undefined : "/dashboard/workflows?new=1"}
        />
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((workflow) => {
            const aiNodes = workflow.definition.nodes.filter((node) => node.data.kind === "ai").length;
            return (
              <Card
                key={workflow.id}
                className="group flex flex-col gap-3 p-4 transition-colors hover:border-[#3f7bf7]/25"
              >
                <div className="flex items-start gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-violet-400/20 bg-gradient-to-br from-violet-500/15 to-indigo-500/5 text-[#5f5fd0]">
                    <WorkflowIcon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <Link href={`/dashboard/workflows/${workflow.id}`} className="block">
                      <p className="truncate text-sm font-semibold transition-colors group-hover:text-[#187adc]">
                        {workflow.name}
                      </p>
                      <p className="mt-0.5 line-clamp-1 text-[10.5px] text-muted-foreground">
                        {workflow.description || "No description yet"}
                      </p>
                    </Link>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Workflow actions">
                        {busyId === workflow.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <MoreHorizontal className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[190px]">
                      <DropdownMenuItem asChild>
                        <Link href={`/dashboard/workflows/${workflow.id}`}>
                          <WorkflowIcon className="h-4 w-4" /> Open builder
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => toggleStatus(workflow)} disabled={busyId === workflow.id}>
                        {workflow.status === "active" ? (
                          <>
                            <Pause className="h-4 w-4" /> Pause workflow
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" /> Activate workflow
                          </>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => duplicateWorkflow(workflow)} disabled={busyId === workflow.id}>
                        <Copy className="h-4 w-4" /> Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setDeleteTarget(workflow)}
                        className="text-red-300 focus:text-red-200"
                      >
                        <Trash2 className="h-4 w-4" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={STATUS_VARIANT[workflow.status]} className="capitalize">
                    {workflow.status}
                  </Badge>
                  <Badge variant="outline">{workflow.definition.nodes.length} nodes</Badge>
                  {aiNodes > 0 ? <Badge variant="violet">{aiNodes} AI</Badge> : null}
                </div>

                <div className="grid grid-cols-3 gap-2 rounded-lg border border-black/[0.06] bg-[#fbfbfc] p-2 text-center">
                  <div>
                    <p className="text-xs font-semibold">{formatCompact(workflow.runCount)}</p>
                    <p className="text-[9px] text-muted-foreground">runs</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold">{workflow.successRate || "—"}%</p>
                    <p className="text-[9px] text-muted-foreground">success</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold">{formatCompact(workflow.creditsUsed)}</p>
                    <p className="text-[9px] text-muted-foreground">credits</p>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                  <span>Updated {relativeTime(workflow.updatedAt)}</span>
                  <Link
                    href={`/dashboard/workflows/${workflow.id}`}
                    className="inline-flex items-center gap-1 text-[#187adc] transition-colors hover:text-[#187adc]"
                  >
                    Open <ArrowUpRight className="h-3 w-3" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={closeCreate}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Create a workflow</DialogTitle>
            <DialogDescription>
              Pick a starting point. You can add, remove and reconnect every step on the canvas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="workflow-name">
                Workflow name
              </label>
              <Input
                id="workflow-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Inbound lead qualifier"
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="workflow-description">
                Description <span className="font-normal text-muted-foreground/60">(optional)</span>
              </label>
              <Textarea
                id="workflow-description"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                placeholder="What should this automation do?"
                rows={2}
              />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Start from</p>
              <div className="grid max-h-64 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 scrollbar-thin">
                {templates.map((template) => {
                  const Icon = templateIcons[template.category] ?? Sparkles;
                  const selected = templateId === template.id;
                  return (
                    <button
                      key={template.id}
                      onClick={() => setTemplateId(template.id)}
                      className={cn(
                        "flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors",
                        selected
                          ? "border-indigo-400/40 bg-[#3f7bf7]/[0.07]"
                          : "border-black/[0.07] bg-[#fbfbfc] hover:border-black/[0.12]",
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Icon className={cn("h-3.5 w-3.5", selected ? "text-[#187adc]" : "text-muted-foreground")} />
                        <span className="text-[11px] font-semibold">{template.name}</span>
                      </span>
                      <span className="text-[9.5px] leading-relaxed text-muted-foreground">{template.description}</span>
                      <span className="text-[9px] text-muted-foreground/70">
                        {template.nodeCount} nodes · {template.aiNodeCount} AI
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => closeCreate(false)}>
              Cancel
            </Button>
            <Button onClick={createWorkflow} disabled={creating}>
              {creating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create workflow
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => (!open ? setDeleteTarget(null) : null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              This removes the workflow and its canvas. Run history is kept for auditing. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={deleteWorkflow}
              disabled={deleting}
              className="bg-red-500/90 text-white shadow-none hover:bg-red-500"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete workflow
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <p className="text-center text-[9px] text-muted-foreground/50">
        {planName} plan · {workflowLimit === null ? "Unlimited active workflows" : `${workflowLimit} active workflows included`}
      </p>
    </div>
  );
}
