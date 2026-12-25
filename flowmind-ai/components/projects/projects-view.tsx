"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { DictateButton } from "@/components/studio/dictate-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { TASK_PRIORITIES, TASK_STATUSES, type Task } from "@/lib/projects";
import { cn } from "@/lib/utils";

interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
}

const STATUS_LABEL: Record<Task["status"], string> = { todo: "To do", doing: "In progress", review: "Review", done: "Done" };
const PRIORITY_STYLE: Record<Task["priority"], string> = {
  low: "text-slate-500",
  medium: "text-sky-600",
  high: "text-amber-600",
  urgent: "text-red-600",
};
const SELECT = "h-9 w-full rounded-xl border border-black/10 bg-white px-2 text-xs";
const DAY = 86_400_000;

const today = () => new Date().toLocaleDateString("en-CA");
const overdue = (task: Task) => Boolean(task.dueDate && task.dueDate < today() && task.status !== "done");

type Draft = Omit<Task, "id"> & { id?: string };

export function ProjectsView({ role }: { role: string }) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [projectId, setProjectId] = useState("");
  const [view, setView] = useState<"board" | "list" | "timeline">("board");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [newProject, setNewProject] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ projects: Project[]; tasks: Task[]; members: { id: string; name: string }[] }>("/api/projects");
      setProjects(data.projects);
      setTasks(data.tasks);
      setMembers(data.members);
    } catch (error) {
      setProjects([]);
      toast.error((error as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const project = projects?.find((item) => item.id === projectId) ?? projects?.[0];
  const mine = useMemo(() => tasks.filter((task) => task.projectId === project?.id), [tasks, project?.id]);
  const done = mine.filter((task) => task.status === "done").length;
  const memberName = (id: string | null) => members.find((member) => member.id === id)?.name ?? "";

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await load();
      return true;
    } catch (error) {
      toast.error((error as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const blank = (status: Task["status"] = "todo"): Draft => ({
    projectId: project!.id,
    title: "",
    description: "",
    status,
    priority: "medium",
    assigneeId: null,
    startDate: null,
    dueDate: null,
    estimateHours: 0,
    spentHours: 0,
  });

  function move(id: string, status: Task["status"]) {
    setTasks((current) => current.map((task) => (task.id === id ? { ...task, status } : task)));
    void run(() => api(`/api/tasks/${id}`, "PATCH", { status }));
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const { id, ...body } = draft;
    if (await run(() => api(id ? `/api/tasks/${id}` : "/api/tasks", id ? "PATCH" : "POST", body))) setDraft(null);
  }

  function exportCsv() {
    const cell = (value: unknown) => {
      const text = String(value ?? "");
      // Leading = + - @ would be run as a formula by spreadsheet programs.
      return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
    };
    const rows = [
      ["Title", "Status", "Priority", "Assignee", "Start", "Due", "Estimate h", "Spent h"],
      ...mine.map((task) => [task.title, STATUS_LABEL[task.status], task.priority, memberName(task.assigneeId), task.startDate, task.dueDate, task.estimateHours, task.spentHours]),
    ];
    const url = URL.createObjectURL(new Blob([rows.map((row) => row.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${project?.name ?? "tasks"}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const card = (task: Task) => (
    <button
      key={task.id}
      type="button"
      draggable
      onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)}
      onClick={() => setDraft(task)}
      className="w-full rounded-xl border border-black/[0.07] bg-white p-3 text-left shadow-sm hover:border-[#3f7bf7]/40"
    >
      <p className="text-xs font-medium text-[#1f2a47]">{task.title}</p>
      <p className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
        <span className={cn("font-semibold capitalize", PRIORITY_STYLE[task.priority])}>{task.priority}</span>
        {task.dueDate ? <span className={cn(overdue(task) && "font-semibold text-red-600")}>Due {task.dueDate}</span> : null}
        {task.assigneeId ? <span>{memberName(task.assigneeId)}</span> : null}
        {task.spentHours || task.estimateHours ? (
          <span>
            {task.spentHours}/{task.estimateHours}h
          </span>
        ) : null}
      </p>
    </button>
  );

  return (
    <div>
      <PageHeader
        title="Projects"
        description="Tasks on a board, as a list or along a timeline, with owners, dates and hours."
        actions={
          <>
            <Button size="sm" variant="outline" onClick={() => setNewProject("")}>
              <Plus className="h-3.5 w-3.5" /> Project
            </Button>
            {project ? (
              <Button size="sm" onClick={() => setDraft(blank())}>
                <Plus className="h-3.5 w-3.5" /> Task
              </Button>
            ) : null}
          </>
        }
      />

      {projects?.length === 0 ? <Card className="p-5 text-sm text-slate-500">Create your first project to start adding tasks.</Card> : null}

      {project ? (
        <>
          <Card className="mb-3 flex flex-wrap items-center gap-2 p-3">
            <span className="h-3 w-3 rounded-full" style={{ background: project.color }} />
            <select aria-label="Project" className={cn(SELECT, "w-52")} value={project.id} onChange={(event) => setProjectId(event.target.value)}>
              {projects!.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <span className="text-xs text-slate-500">
              {done}/{mine.length} done
              {mine.some(overdue) ? ` · ${mine.filter(overdue).length} overdue` : ""}
            </span>
            <div className="ml-auto flex gap-1.5">
              {(["board", "list", "timeline"] as const).map((value) => (
                <Button key={value} size="sm" variant={view === value ? "default" : "ghost"} className="capitalize" onClick={() => setView(value)}>
                  {value}
                </Button>
              ))}
              <Button size="sm" variant="ghost" onClick={exportCsv} aria-label="Export as CSV">
                <Download className="h-3.5 w-3.5" />
              </Button>
              {role !== "member" ? (
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Delete project"
                  onClick={() => {
                    if (window.confirm(`Delete "${project.name}" and all its tasks?`)) void run(() => api(`/api/projects/${project.id}`, "DELETE"));
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </div>
          </Card>

          {view === "board" ? (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
              {TASK_STATUSES.map((status) => (
                <div
                  key={status}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    const id = event.dataTransfer.getData("text/plain");
                    if (id) move(id, status);
                  }}
                  className="min-h-[220px] space-y-2 rounded-2xl bg-slate-100/70 p-2"
                >
                  <div className="flex items-center justify-between px-1 text-[11px] font-semibold text-slate-600">
                    <span>
                      {STATUS_LABEL[status]} · {mine.filter((task) => task.status === status).length}
                    </span>
                    <button type="button" aria-label={`Add task to ${STATUS_LABEL[status]}`} onClick={() => setDraft(blank(status))}>
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  {mine.filter((task) => task.status === status).map(card)}
                </div>
              ))}
            </div>
          ) : view === "list" ? (
            <Card className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-black/5 text-slate-500">
                  <tr>
                    {["Task", "Status", "Priority", "Assignee", "Due", "Hours"].map((head) => (
                      <th key={head} className="p-3 font-medium">
                        {head}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/5">
                  {mine.map((task) => (
                    <tr key={task.id} className="cursor-pointer hover:bg-black/[0.02]" onClick={() => setDraft(task)}>
                      <td className="p-3 font-medium text-[#1f2a47]">{task.title}</td>
                      <td className="p-3">
                        <Badge variant="outline">{STATUS_LABEL[task.status]}</Badge>
                      </td>
                      <td className={cn("p-3 capitalize", PRIORITY_STYLE[task.priority])}>{task.priority}</td>
                      <td className="p-3">{memberName(task.assigneeId) || "—"}</td>
                      <td className={cn("p-3", overdue(task) && "font-semibold text-red-600")}>{task.dueDate ?? "—"}</td>
                      <td className="p-3">
                        {task.spentHours}/{task.estimateHours}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!mine.length ? <p className="p-4 text-xs text-slate-500">No tasks yet.</p> : null}
            </Card>
          ) : (
            <Timeline tasks={mine} color={project.color} onOpen={setDraft} />
          )}
        </>
      ) : null}

      <Dialog open={newProject !== null} onOpenChange={(open) => (!open ? setNewProject(null) : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>Give it a short name.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={async (event) => {
              event.preventDefault();
              const colors = ["#6366f1", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444", "#8b5cf6"];
              const created = await run(async () => {
                const data = await api<{ id: string }>("/api/projects", "POST", { name: newProject, color: colors[(projects?.length ?? 0) % colors.length] });
                setProjectId(data.id);
              });
              if (created) setNewProject(null);
            }}
            className="space-y-3"
          >
            <Input autoFocus required value={newProject ?? ""} onChange={(event) => setNewProject(event.target.value)} placeholder="Website relaunch" />
            <DialogFooter>
              <Button type="submit" disabled={busy}>
                Create
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(draft)} onOpenChange={(open) => (!open ? setDraft(null) : null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{draft?.id ? "Edit task" : "New task"}</DialogTitle>
            <DialogDescription>{project?.name}</DialogDescription>
          </DialogHeader>
          {draft ? (
            <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">Title</Label>
                <Input required value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Details</Label>
                  <DictateButton onText={(text) => setDraft((current) => (current ? { ...current, description: `${current.description} ${text}`.trim() } : current))} />
                </div>
                <Textarea rows={4} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
              </div>
              <Pick label="Status" value={draft.status} options={TASK_STATUSES.map((value) => [value, STATUS_LABEL[value]])} onChange={(value) => setDraft({ ...draft, status: value as Task["status"] })} />
              <Pick label="Priority" value={draft.priority} options={TASK_PRIORITIES.map((value) => [value, value])} onChange={(value) => setDraft({ ...draft, priority: value as Task["priority"] })} />
              <Pick label="Assignee" value={draft.assigneeId ?? ""} options={[["", "Nobody"], ...members.map((member) => [member.id, member.name] as [string, string])]} onChange={(value) => setDraft({ ...draft, assigneeId: value || null })} />
              <div />
              <div className="space-y-1.5">
                <Label className="text-xs">Start</Label>
                <Input type="date" value={draft.startDate ?? ""} onChange={(event) => setDraft({ ...draft, startDate: event.target.value || null })} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Due</Label>
                <Input type="date" value={draft.dueDate ?? ""} onChange={(event) => setDraft({ ...draft, dueDate: event.target.value || null })} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Estimate (hours)</Label>
                <Input type="number" min={0} step="0.25" value={draft.estimateHours} onChange={(event) => setDraft({ ...draft, estimateHours: Number(event.target.value) })} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Time spent (hours)</Label>
                <Input type="number" min={0} step="0.25" value={draft.spentHours} onChange={(event) => setDraft({ ...draft, spentHours: Number(event.target.value) })} />
              </div>
              <DialogFooter className="sm:col-span-2">
                {draft.id ? (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={async () => {
                      if (window.confirm("Delete this task?") && (await run(() => api(`/api/tasks/${draft.id}`, "DELETE")))) setDraft(null);
                    }}
                  >
                    Delete
                  </Button>
                ) : null}
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: (readonly [string, string])[] | string[][]; onChange: (value: string) => void }) {
  return (
    <label className="space-y-1.5">
      <span className="block text-xs font-medium">{label}</span>
      <select className={cn(SELECT, "capitalize")} value={value} onChange={(event) => onChange(event.target.value)}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A simple Gantt chart: one bar per task from start to due date. */
function Timeline({ tasks, color, onOpen }: { tasks: Task[]; color: string; onOpen: (task: Task) => void }) {
  const dated = tasks
    .filter((task) => task.startDate || task.dueDate)
    .map((task) => {
      const start = Date.parse(task.startDate ?? task.dueDate!);
      const end = Math.max(start, Date.parse(task.dueDate ?? task.startDate!));
      return { task, start, end };
    })
    .sort((a, b) => a.start - b.start);

  if (!dated.length) return <Card className="p-4 text-xs text-slate-500">Give tasks a start or due date to see them here.</Card>;

  const min = Math.min(...dated.map((item) => item.start));
  const max = Math.max(...dated.map((item) => item.end)) + DAY;
  const span = max - min;

  return (
    <Card className="overflow-x-auto p-4">
      <div className="min-w-[640px] space-y-1.5">
        <div className="flex justify-between pl-48 text-[10px] text-slate-400">
          <span>{new Date(min).toLocaleDateString()}</span>
          <span>{new Date(max - DAY).toLocaleDateString()}</span>
        </div>
        {dated.map(({ task, start, end }) => (
          <button key={task.id} type="button" onClick={() => onOpen(task)} className="flex w-full items-center text-left">
            <span className="w-48 shrink-0 truncate pr-3 text-xs text-[#1f2a47]">{task.title}</span>
            <span className="relative h-5 flex-1 rounded bg-slate-100">
              <span
                className="absolute top-0 h-5 rounded"
                style={{
                  left: `${((start - min) / span) * 100}%`,
                  width: `${Math.max(1.5, ((end - start + DAY) / span) * 100)}%`,
                  background: overdue(task) ? "#ef4444" : color,
                  opacity: task.status === "done" ? 0.45 : 1,
                }}
              />
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}
