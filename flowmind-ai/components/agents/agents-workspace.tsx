"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bot,
  BrainCircuit,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock3,
  Globe,
  Loader2,
  Mail,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Square,
  Trash2,
  Wrench,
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
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/dashboard/page-header";
import { EmptyState } from "@/components/dashboard/empty-state";
import { deleteDemoItem, DEMO_STORAGE_KEYS, loadDemoCollection, saveDemoItem } from "@/lib/demo-store";
import { cn, formatCompact, formatNumber, relativeTime } from "@/lib/utils";
import type { Agent, AgentTask, AgentTool } from "@/lib/types";

const TOOLS: { id: AgentTool; label: string; description: string; icon: typeof Globe }[] = [
  { id: "web_search", label: "Web search", description: "Research companies, news and public context.", icon: Globe },
  { id: "send_email", label: "Send email", description: "Draft and send a message through a connected sender.", icon: Mail },
  { id: "check_calendar", label: "Calendar", description: "Read availability and suggest meeting times.", icon: Calendar },
];

const PRESETS = [
  {
    name: "SDR Research Agent",
    goal: "Research inbound leads, enrich company data, score fit and draft a personalized first email.",
    tools: ["web_search", "send_email"] as AgentTool[],
  },
  {
    name: "Meeting Prep Agent",
    goal: "Before every customer call, gather recent company news, open deals and a suggested agenda.",
    tools: ["web_search", "check_calendar"] as AgentTool[],
  },
  {
    name: "Support Resolution Agent",
    goal: "Investigate support tickets, search the knowledge base, and send a resolution or escalation email.",
    tools: ["web_search", "send_email"] as AgentTool[],
  },
];

const EMPTY_AGENT = { name: "", goal: "", model: "auto", tools: [] as AgentTool[], status: "active" as Agent["status"] };

export function AgentsWorkspace({
  initialAgents,
  initialTasks,
  demo,
  role,
  planName,
  agentLimit,
  openNew,
}: {
  initialAgents: Agent[];
  initialTasks: AgentTask[];
  demo: boolean;
  role: "owner" | "admin" | "member";
  planName: string;
  agentLimit: number | null;
  openNew: boolean;
}) {
  const router = useRouter();
  const [agents, setAgents] = useState(initialAgents);
  const [tasks, setTasks] = useState(initialTasks);
  const [selectedId, setSelectedId] = useState(initialAgents[0]?.id ?? "");
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(openNew);
  const [form, setForm] = useState(EMPTY_AGENT);
  const [saving, setSaving] = useState(false);
  const [runInput, setRunInput] = useState("");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<AgentTask | null>(null);
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Agent | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeInfo, setUpgradeInfo] = useState<{ required?: number; remaining?: number }>({});

  const canManage = role !== "member";

  useEffect(() => {
    if (!demo) return;
    const storedAgents = loadDemoCollection(DEMO_STORAGE_KEYS.agents, initialAgents);
    const storedTasks = loadDemoCollection(DEMO_STORAGE_KEYS.agentTasks, initialTasks);
    setAgents(storedAgents);
    setTasks(storedTasks);
    setSelectedId((current) => (storedAgents.some((agent) => agent.id === current) ? current : storedAgents[0]?.id ?? ""));
  }, [demo, initialAgents, initialTasks]);

  useEffect(() => {
    if (openNew) setCreateOpen(true);
  }, [openNew]);

  const selected = agents.find((agent) => agent.id === selectedId) ?? agents[0] ?? null;
  const selectedTasks = useMemo(
    () => tasks.filter((task) => task.agentId === selected?.id).slice(0, 12),
    [selected?.id, tasks],
  );

  const filteredAgents = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return agents;
    return agents.filter(
      (agent) => agent.name.toLowerCase().includes(search) || agent.goal.toLowerCase().includes(search),
    );
  }, [agents, query]);

  const totals = useMemo(
    () => ({
      active: agents.filter((agent) => agent.status === "active").length,
      tasks: agents.reduce((sum, agent) => sum + agent.tasksCompleted, 0),
      credits: agents.reduce((sum, agent) => sum + agent.creditsUsed, 0),
    }),
    [agents],
  );

  function openCreate(preset?: (typeof PRESETS)[number]) {
    setForm(
      preset
        ? { name: preset.name, goal: preset.goal, model: "auto", tools: preset.tools, status: "active" }
        : EMPTY_AGENT,
    );
    setCreateOpen(true);
  }

  function toggleTool(tool: AgentTool) {
    setForm((current) => ({
      ...current,
      tools: current.tools.includes(tool) ? current.tools.filter((item) => item !== tool) : [...current.tools, tool],
    }));
  }

  async function createAgent() {
    if (!form.name.trim() || !form.goal.trim()) {
      toast.error("Give the agent a name and a clear goal");
      return;
    }
    setSaving(true);
    try {
      const response = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not create the agent");
      const agent = json.agent as Agent;
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.agents, agent);
      setAgents((current) => [agent, ...current]);
      setSelectedId(agent.id);
      setCreateOpen(false);
      setRunResult(null);
      toast.success("Agent created", { description: "Give it a task below to see the reasoning trace." });
      router.refresh();
    } catch (error) {
      toast.error("Create failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(agent: Agent) {
    const status: Agent["status"] = agent.status === "active" ? "paused" : "active";
    setBusyId(agent.id);
    try {
      const response = await fetch(`/api/agents/${agent.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not update the agent");
      const updated = { ...agent, status };
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.agents, updated);
      setAgents((current) => current.map((item) => (item.id === agent.id ? updated : item)));
      toast.success(status === "active" ? "Agent resumed" : "Agent paused");
    } catch (error) {
      toast.error("Update failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setBusyId(null);
    }
  }

  async function runTask() {
    if (!selected) return;
    if (!runInput.trim()) {
      toast.error("Tell the agent what to do");
      return;
    }
    setRunning(true);
    setRunResult(null);
    try {
      const response = await fetch(`/api/agents/${selected.id}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          input: runInput.trim(),
          agent: {
            name: selected.name,
            goal: selected.goal,
            model: selected.model,
            tools: selected.tools,
          },
        }),
      });
      const json = await response.json();
      if (response.status === 402) {
        setUpgradeInfo({ required: json.required, remaining: json.remaining });
        setUpgradeOpen(true);
        return;
      }
      if (!response.ok) throw new Error(json.message ?? json.error ?? "The agent task failed");

      const task = json.task as AgentTask;
      if (demo) {
        saveDemoItem(DEMO_STORAGE_KEYS.agentTasks, task);
        const updatedAgent = {
          ...selected,
          tasksCompleted: selected.tasksCompleted + 1,
          creditsUsed: selected.creditsUsed + task.creditsUsed,
        };
        saveDemoItem(DEMO_STORAGE_KEYS.agents, updatedAgent);
        setAgents((current) => current.map((item) => (item.id === selected.id ? updatedAgent : item)));
      }
      setTasks((current) => [task, ...current]);
      setRunResult(task);
      setExpandedTask(task.id);
      setRunInput("");
      toast.success("Agent task completed", {
        description: `${json.creditsUsed} credits used${json.demo ? " · demo tools simulated" : ""}.`,
      });
      router.refresh();
    } catch (error) {
      toast.error("Task failed", {
        description: error instanceof Error ? error.message : "Nothing ran or was charged.",
      });
    } finally {
      setRunning(false);
    }
  }

  async function deleteAgent() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(`/api/agents/${deleteTarget.id}`, { method: "DELETE" });
      const json = await response.json();
      if (!response.ok) throw new Error(json.message ?? json.error ?? "Could not delete the agent");
      if (demo) deleteDemoItem(DEMO_STORAGE_KEYS.agents, deleteTarget.id);
      setAgents((current) => current.filter((agent) => agent.id !== deleteTarget.id));
      setTasks((current) => current.filter((task) => task.agentId !== deleteTarget.id));
      if (selectedId === deleteTarget.id) {
        const next = agents.find((agent) => agent.id !== deleteTarget.id);
        setSelectedId(next?.id ?? "");
        setRunResult(null);
      }
      setDeleteTarget(null);
      toast.success("Agent deleted");
    } catch (error) {
      toast.error("Delete failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader
        title="AI Agents"
        description="Give an agent a goal and tools, then hand it a task. Every run is a 10-credit metered action with a visible step trace."
        actions={
          <Button size="sm" onClick={() => openCreate()} disabled={!canManage}>
            <Plus className="h-3.5 w-3.5" /> New agent
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600">
            <BrainCircuit className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Agents</p>
            <p className="text-lg font-semibold">
              {agents.length}
              <span className="text-xs font-normal text-muted-foreground"> / {agentLimit ?? "∞"}</span>
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]">
            <Play className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Active</p>
            <p className="text-lg font-semibold">{totals.active}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 p-3.5">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-sky-400/20 bg-sky-500/10 text-sky-300">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Tasks completed</p>
            <p className="text-lg font-semibold">{formatCompact(totals.tasks)}</p>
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

      {demo && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.05] px-4 py-2.5 text-[11px] text-amber-700/80 sm:flex-row sm:items-center sm:justify-between">
          <span>
            Demo tools are simulated in the step trace. Connect an AI key and the relevant integrations for real work, and
            agents never pretend a tool ran when it did not.
          </span>
          <a href="/dashboard/integrations" className="shrink-0 font-medium text-amber-700 hover:underline">
            Integrations →
          </a>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[310px_1fr]">
        <div className="space-y-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search agents…"
              className="h-9 pl-8 text-xs"
            />
          </div>
          {filteredAgents.length === 0 ? (
            <EmptyState
              icon={BrainCircuit}
              title={query ? "No matching agents" : "No agents yet"}
              description={
                query
                  ? "Try a different search."
                  : "Create a research, meeting prep or support agent and hand it a real task."
              }
              action={query ? undefined : "Create an agent"}
              href={query ? undefined : "/dashboard/agents?new=1"}
              className="py-12"
            />
          ) : (
            filteredAgents.map((agent) => (
              <button
                key={agent.id}
                onClick={() => {
                  setSelectedId(agent.id);
                  setRunResult(null);
                }}
                className={cn(
                  "w-full rounded-2xl border p-3 text-left transition-colors",
                  selected?.id === agent.id
                    ? "border-[#3f7bf7]/30 bg-[#3f7bf7]/[0.06]"
                    : "border-black/[0.06] bg-[#fbfbfc] hover:border-black/[0.1]",
                )}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={cn(
                      "grid h-8 w-8 shrink-0 place-items-center rounded-xl border",
                      agent.status === "active"
                        ? "border-emerald-200 bg-emerald-50 text-emerald-600"
                        : "border-black/[0.08] bg-[#f7f8fa] text-muted-foreground",
                    )}
                  >
                    <Bot className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold">{agent.name}</p>
                    <p className="mt-0.5 line-clamp-2 text-[9.5px] leading-relaxed text-muted-foreground">{agent.goal}</p>
                  </div>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <Badge variant={agent.status === "active" ? "success" : "warning"} className="text-[8px]">
                    {agent.status}
                  </Badge>
                  <Badge variant="outline" className="text-[8px]">
                    {agent.tools.length} tools
                  </Badge>
                  <span className="ml-auto text-[9px] text-muted-foreground">{formatCompact(agent.tasksCompleted)} tasks</span>
                </div>
              </button>
            ))
          )}
        </div>

        <div className="min-w-0 space-y-4">
          {!selected ? (
            <Card className="grid place-items-center p-12 text-center">
              <div>
                <BrainCircuit className="mx-auto h-8 w-8 text-[#187adc]/60" />
                <p className="mt-3 text-sm font-medium">No agent selected</p>
                <p className="mt-1 text-[11px] text-muted-foreground">Create an agent to start running tasks.</p>
                <Button size="sm" className="mt-3" onClick={() => openCreate()} disabled={!canManage}>
                  <Plus className="h-3.5 w-3.5" /> Create agent
                </Button>
              </div>
            </Card>
          ) : (
            <>
              <Card className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-gradient-to-br from-indigo-500/20 to-violet-500/5 text-[#187adc]">
                      <BrainCircuit className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{selected.name}</p>
                        <Badge variant={selected.status === "active" ? "success" : "warning"} className="capitalize">
                          {selected.status}
                        </Badge>
                        <Badge variant="violet">{selected.model}</Badge>
                      </div>
                      <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-muted-foreground">{selected.goal}</p>
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8" aria-label="Agent actions">
                        {busyId === selected.id ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <MoreHorizontal className="h-4 w-4" />
                        )}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[200px]">
                      <DropdownMenuItem onClick={() => toggleStatus(selected)} disabled={!canManage}>
                        {selected.status === "active" ? (
                          <>
                            <Pause className="h-4 w-4" /> Pause agent
                          </>
                        ) : (
                          <>
                            <Play className="h-4 w-4" /> Resume agent
                          </>
                        )}
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openCreate()} disabled={!canManage}>
                        <Plus className="h-4 w-4" /> New agent
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        onClick={() => setDeleteTarget(selected)}
                        className="text-red-300 focus:text-red-200"
                        disabled={!canManage}
                      >
                        <Trash2 className="h-4 w-4" /> Delete agent
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  {TOOLS.map((tool) => {
                    const enabled = selected.tools.includes(tool.id);
                    return (
                      <Badge key={tool.id} variant={enabled ? "secondary" : "outline"} className={enabled ? "text-foreground" : "opacity-50"}>
                        <tool.icon className="h-3 w-3" /> {tool.label}
                      </Badge>
                    );
                  })}
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-2.5 text-center">
                  <div>
                    <p className="text-xs font-semibold">{formatCompact(selected.tasksCompleted)}</p>
                    <p className="text-[9px] text-muted-foreground">tasks done</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold">{formatNumber(selected.creditsUsed)}</p>
                    <p className="text-[9px] text-muted-foreground">credits used</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold">{relativeTime(selected.createdAt)}</p>
                    <p className="text-[9px] text-muted-foreground">created</p>
                  </div>
                </div>
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold">Run a task</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      One task costs 10 credits. The balance is checked before the model runs.
                    </p>
                  </div>
                  <Badge variant="violet">
                    <Zap className="h-3 w-3" /> 10 credits
                  </Badge>
                </div>
                <Textarea
                  value={runInput}
                  onChange={(event) => setRunInput(event.target.value)}
                  rows={3}
                  placeholder="e.g. Research Priya Nair at Northstar Analytics and draft an intro email."
                  className="mt-3 text-xs"
                  disabled={running}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[9px] text-muted-foreground">
                    {selected.status === "paused"
                      ? "This agent is paused. Resume it before running live tasks."
                      : "Tools only execute when their integration is connected."}
                  </p>
                  <Button size="sm" onClick={runTask} disabled={running || !runInput.trim()}>
                    {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                    {running ? "Working…" : "Run task"}
                  </Button>
                </div>

                {running && (
                  <div className="mt-3 space-y-2 rounded-xl border border-[#3f7bf7]/15 bg-indigo-500/[0.04] p-3">
                    {["Planning the task", "Selecting tools", "Writing the deliverable"].map((step, index) => (
                      <div key={step} className="flex items-center gap-2 text-[10px] text-[#187adc]">
                        {index === 0 ? <Loader2 className="h-3 w-3 animate-spin" /> : <CircleDot className="h-3 w-3" />}
                        {step}
                      </div>
                    ))}
                  </div>
                )}

                {runResult && (
                  <div className="mt-3 space-y-2">
                    <div className="rounded-xl border border-emerald-400/15 bg-emerald-500/[0.04] p-3">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <p className="text-[11px] font-medium text-emerald-200">Task completed</p>
                        <span className="ml-auto text-[9px] text-muted-foreground">just now · 10 credits</span>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-[11px] leading-relaxed text-foreground/90">
                        {runResult.output}
                      </p>
                    </div>
                    <div className="space-y-1.5">
                      {runResult.steps.map((step, index) => (
                        <div key={`${step.label}-${index}`} className="flex items-start gap-2 rounded-lg border border-black/[0.06] bg-[#fbfbfc] px-3 py-2">
                          <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-[8px] text-emerald-600">
                            {index + 1}
                          </span>
                          <div>
                            <p className="text-[10px] font-medium">{step.label}</p>
                            <p className="text-[9.5px] leading-relaxed text-muted-foreground">{step.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </Card>

              <Card className="p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold">Task history</p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">The latest runs and their step traces.</p>
                  </div>
                  <Badge variant="secondary">{selectedTasks.length}</Badge>
                </div>
                {selectedTasks.length === 0 ? (
                  <p className="py-8 text-center text-[11px] text-muted-foreground">No tasks yet. Run the first one above.</p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {selectedTasks.map((task) => {
                      const open = expandedTask === task.id;
                      return (
                        <div key={task.id} className="rounded-xl border border-black/[0.06] bg-[#fbfbfc]">
                          <button
                            onClick={() => setExpandedTask(open ? null : task.id)}
                            className="flex w-full items-start gap-2.5 p-3 text-left"
                          >
                            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg border border-emerald-400/15 bg-emerald-50 text-emerald-600">
                              <CheckCircle2 className="h-3 w-3" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-1 text-[11px] font-medium">{task.input}</p>
                              <p className="mt-0.5 text-[9px] text-muted-foreground">
                                {relativeTime(task.createdAt)} · {task.creditsUsed} credits · {task.steps.length} steps
                              </p>
                            </div>
                            {open ? (
                              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                            )}
                          </button>
                          {open && (
                            <div className="border-t border-black/[0.05] px-3 py-2.5">
                              <p className="whitespace-pre-wrap text-[10.5px] leading-relaxed text-foreground/85">{task.output}</p>
                              <div className="mt-2 space-y-1">
                                {task.steps.map((step, index) => (
                                  <div key={`${task.id}-${index}`} className="flex items-start gap-1.5 text-[9.5px] text-muted-foreground">
                                    <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-indigo-400" />
                                    <span>
                                      <span className="font-medium text-foreground/85">{step.label}:</span> {step.detail}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            </>
          )}
        </div>
      </div>

      <p className="text-center text-[9px] text-muted-foreground/50">
        {planName} plan · {agentLimit === null ? "Unlimited agents" : `${agentLimit} agents included`} · 10 credits per task
      </p>

      {/* Create agent */}
      <Dialog
        open={createOpen}
        onOpenChange={(open) => {
          setCreateOpen(open);
          if (!open && openNew) router.replace("/dashboard/agents");
        }}
      >
        <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto scrollbar-thin">
          <DialogHeader>
            <DialogTitle>Create an AI agent</DialogTitle>
            <DialogDescription>
              Describe a clear goal and choose the tools it may use. The agent works step by step and reports honestly when a
              tool is unavailable.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              {PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() => openCreate(preset)}
                  className="rounded-xl border border-black/[0.07] bg-[#fbfbfc] p-2.5 text-left transition-colors hover:border-[#3f7bf7]/30"
                >
                  <p className="text-[10px] font-semibold">{preset.name}</p>
                  <p className="mt-1 line-clamp-2 text-[9px] leading-relaxed text-muted-foreground">{preset.goal}</p>
                </button>
              ))}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="agent-name">
                Agent name
              </label>
              <Input
                id="agent-name"
                value={form.name}
                onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                placeholder="SDR Research Agent"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="agent-goal">
                Goal
              </label>
              <Textarea
                id="agent-goal"
                value={form.goal}
                onChange={(event) => setForm((current) => ({ ...current, goal: event.target.value }))}
                rows={3}
                placeholder="What should this agent accomplish, and what does a great deliverable look like?"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground" htmlFor="agent-model">
                Model
              </label>
              <select
                id="agent-model"
                value={form.model}
                onChange={(event) => setForm((current) => ({ ...current, model: event.target.value }))}
                className="h-10 w-full rounded-lg border border-black/[0.08] bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                <option value="auto">Automatic · free Groq or Gemini</option>
                <option value="gpt-4o-mini">GPT-4o mini · fast + cheap</option>
                <option value="gpt-4o">GPT-4o · most capable</option>
                <option value="gpt-4.1-mini">GPT-4.1 mini · balanced</option>
              </select>
            </div>
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Tools</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {TOOLS.map((tool) => {
                  const enabled = form.tools.includes(tool.id);
                  return (
                    <button
                      key={tool.id}
                      onClick={() => toggleTool(tool.id)}
                      className={cn(
                        "rounded-xl border p-3 text-left transition-colors",
                        enabled
                          ? "border-indigo-400/35 bg-[#3f7bf7]/[0.07]"
                          : "border-black/[0.07] bg-[#fbfbfc] hover:border-black/[0.12]",
                      )}
                    >
                      <span className="flex items-center gap-1.5">
                        <tool.icon className={cn("h-3.5 w-3.5", enabled ? "text-[#187adc]" : "text-muted-foreground")} />
                        <span className="text-[10px] font-semibold">{tool.label}</span>
                        {enabled ? <CheckCircle2 className="ml-auto h-3 w-3 text-[#187adc]" /> : null}
                      </span>
                      <span className="mt-1 block text-[9px] leading-relaxed text-muted-foreground">{tool.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={createAgent} disabled={saving}>
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Create agent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <UpgradeDialog
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        actionLabel="AI agent task"
        required={upgradeInfo.required}
        remaining={upgradeInfo.remaining}
      />

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => (!open ? setDeleteTarget(null) : null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Delete “{deleteTarget?.name}”?</DialogTitle>
            <DialogDescription>
              The agent and its task history are removed from this workspace. This cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={deleteAgent}
              disabled={deleting}
              className="bg-red-500/90 text-white shadow-none hover:bg-red-500"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Delete agent
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
