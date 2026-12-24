"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addEdge,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  Cloud,
  Loader2,
  PanelRight,
  Play,
  Save,
  Settings2,
  Sparkles,
  Workflow as WorkflowIcon,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { NodePalette } from "./node-palette";
import { NodeSettings } from "./node-settings";
import { FlowNodeRenderer, type FlowNodeData } from "./flow-node";
import { ExecutionLogs } from "./execution-logs";
import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
import { defaultNodeData, findNodeDefinition, type NodeDefinition } from "@/lib/workflow-catalog";
import { getDemoWorkflow, saveDemoWorkflow } from "@/lib/demo-workflow-store";
import type {
  RunLogEntry,
  Workflow,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowStatus,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type FlowNode = Node<FlowNodeData, "ai-automation">;
type FlowEdge = Edge;

const nodeTypes = { 'ai-automation': FlowNodeRenderer } as NodeTypes;

function node(id: string, subtype: string, label: string, x: number, y: number): WorkflowNode {
  const definition = findNodeDefinition(subtype);
  return {
    id,
    type: "ai-automation",
    position: { x, y },
    data: defaultNodeData(definition, label),
  };
}

function defaultDefinition(): WorkflowDefinition {
  return {
    nodes: [
      node("trigger-new", "webhook", "New lead webhook", 40, 160),
      node("ai-new", "gpt_prompt", "Qualify with AI", 350, 160),
      node("branch-new", "branch", "High intent?", 660, 160),
      node("email-new", "send_email", "Send intro email", 980, 60),
      node("crm-new", "crm_contact", "Add to CRM", 980, 280),
    ],
    edges: [
      { id: "e-new-1", source: "trigger-new", target: "ai-new", animated: true },
      { id: "e-new-2", source: "ai-new", target: "branch-new", animated: true },
      { id: "e-new-3", source: "branch-new", target: "email-new", sourceHandle: "true", label: "Yes" },
      { id: "e-new-4", source: "branch-new", target: "crm-new", sourceHandle: "false", label: "No" },
    ],
  };
}

function toFlowNodes(definition: WorkflowDefinition): FlowNode[] {
  return definition.nodes.map((item) => ({
    id: item.id,
    type: "ai-automation" as const,
    position: item.position,
    data: { ...item.data, status: undefined },
  }));
}

function toFlowEdges(definition: WorkflowDefinition): FlowEdge[] {
  return definition.edges.map((edge) => ({
    ...edge,
    type: "smoothstep",
    markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "#818cf8" },
    labelStyle: { fill: "rgba(226,232,240,.7)", fontSize: 9 },
    labelBgStyle: { fill: "#0c0c18", fillOpacity: 0.9 },
  }));
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function BuilderInner({
  workflow,
  demo,
  workflowId,
}: {
  workflow: Workflow | null;
  demo: boolean;
  workflowId: string;
}) {
  const router = useRouter();
  const { screenToFlowPosition } = useReactFlow();

  const initial = useMemo(() => workflow?.definition ?? defaultDefinition(), [workflow]);
  const [nodes, setNodes, onNodesChange] = useNodesState<FlowNode>(toFlowNodes(initial));
  const [edges, setEdges, onEdgesChange] = useEdgesState<FlowEdge>(toFlowEdges(initial));

  const [name, setName] = useState(workflow?.name ?? "Untitled workflow");
  const [description, setDescription] = useState(workflow?.description ?? "");
  const [status, setStatus] = useState<WorkflowStatus>(workflow?.status ?? "draft");
  const [currentId, setCurrentId] = useState<string | null>(workflow?.id ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [runState, setRunState] = useState<"idle" | "running" | "success" | "failed">("idle");
  const [logs, setLogs] = useState<RunLogEntry[]>([]);
  const [logsOpen, setLogsOpen] = useState(false);
  const [runCredits, setRunCredits] = useState(0);
  const [upgrade, setUpgrade] = useState<{ open: boolean; required?: number; remaining?: number }>({ open: false });
  const [mobilePanel, setMobilePanel] = useState<"palette" | "settings" | null>(null);
  const nodeCounter = useRef(1);

  // Demo workflows live in localStorage. If the server rendered this page
  // without a workflow (new demo id), hydrate the editor from local storage.
  const demoHydrated = useRef(false);
  const stats = useRef({
    runCount: workflow?.runCount ?? 0,
    successRate: workflow?.successRate ?? 0,
    creditsUsed: workflow?.creditsUsed ?? 0,
  });

  useEffect(() => {
    if (workflow || demoHydrated.current) return;
    if (!demo || !workflowId || workflowId === "new") return;
    const stored = getDemoWorkflow(workflowId);
    if (!stored) return;
    demoHydrated.current = true;
    setCurrentId(stored.id);
    setName(stored.name);
    setDescription(stored.description);
    setStatus(stored.status);
    setNodes(toFlowNodes(stored.definition));
    setEdges(toFlowEdges(stored.definition));
    stats.current = {
      runCount: stored.runCount,
      successRate: stored.successRate,
      creditsUsed: stored.creditsUsed,
    };
  }, [demo, setEdges, setNodes, workflow, workflowId]);

  const selectedNode = nodes.find((item) => item.id === selectedId) ?? null;
  const aiNodeCount = nodes.filter((item) => item.data.kind === "ai").length;
  const runCost = aiNodeCount * 5;

  const onConnect = useCallback(
    (connection: Connection) => {
      const label = connection.sourceHandle === "true" ? "Yes" : connection.sourceHandle === "false" ? "No" : undefined;
      setEdges((current) =>
        addEdge(
          {
            ...connection,
            id: `e-${Date.now()}`,
            type: "smoothstep",
            animated: true,
            label,
            markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: "#818cf8" },
            labelStyle: { fill: "rgba(226,232,240,.7)", fontSize: 9 },
            labelBgStyle: { fill: "#0c0c18", fillOpacity: 0.9 },
          },
          current,
        ),
      );
    },
    [setEdges],
  );

  const addNodeAt = useCallback(
    (definition: NodeDefinition, position?: { x: number; y: number }) => {
      const id = `${definition.subtype}-${Date.now()}-${nodeCounter.current++}`;
      const newNode: FlowNode = {
        id,
        type: "ai-automation",
        position: position ?? { x: 120 + (nodes.length % 3) * 260, y: 80 + Math.floor(nodes.length / 3) * 150 },
        data: defaultNodeData(definition),
      };
      setNodes((current) => [...current, newNode]);
      setSelectedId(id);
      setMobilePanel(null);
    },
    [nodes.length, setNodes],
  );

  const onDragStart = useCallback((event: React.DragEvent, definition: NodeDefinition) => {
    event.dataTransfer.setData("application/ai-automation-node", definition.subtype);
    event.dataTransfer.effectAllowed = "move";
  }, []);

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const subtype = event.dataTransfer.getData("application/ai-automation-node");
      if (!subtype) return;
      const definition = findNodeDefinition(subtype);
      addNodeAt(definition, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
    },
    [addNodeAt, screenToFlowPosition],
  );

  const updateNodeData = useCallback(
    (id: string, data: FlowNodeData) => {
      setNodes((current) => current.map((item) => (item.id === id ? { ...item, data } : item)));
    },
    [setNodes],
  );

  const deleteNode = useCallback(
    (id: string) => {
      setNodes((current) => current.filter((item) => item.id !== id));
      setEdges((current) => current.filter((edge) => edge.source !== id && edge.target !== id));
      setSelectedId(null);
      toast.success("Node deleted");
    },
    [setEdges, setNodes],
  );

  const serializeDefinition = useCallback((): WorkflowDefinition => {
    return {
      nodes: nodes.map((item) => ({
        id: item.id,
        type: "ai-automation",
        position: item.position,
        data: {
          ...item.data,
          status: undefined,
        },
      })),
      edges: edges.map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        sourceHandle: edge.sourceHandle,
        label: typeof edge.label === "string" ? edge.label : undefined,
        animated: Boolean(edge.animated),
      })),
    };
  }, [edges, nodes]);

  const save = useCallback(async (): Promise<string | null> => {
    if (!name.trim()) {
      toast.error("Give your workflow a name first");
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        description,
        status,
        definition: serializeDefinition(),
      };
      const response = await fetch(currentId ? `/api/workflows/${currentId}` : "/api/workflows", {
        method: currentId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) throw new Error(json.error ?? "Could not save workflow");
      const id = json.workflow?.id ?? currentId;
      setCurrentId(id);
      if (json.demo && id) {
        saveDemoWorkflow({
          id,
          name: payload.name,
          description: payload.description,
          status: payload.status,
          definition: payload.definition,
          ...stats.current,
          updatedAt: new Date().toISOString(),
        });
      }
      if (!currentId && id) router.replace(`/dashboard/workflows/${id}`);
      toast.success(json.demo ? "Workflow saved to this demo session" : "Workflow saved", {
        description: `${nodes.length} nodes · ${runCost} credits per run`,
      });
      return id;
    } catch (error) {
      toast.error("Save failed", { description: error instanceof Error ? error.message : "Try again" });
      return null;
    } finally {
      setSaving(false);
    }
  }, [currentId, description, name, nodes.length, router, runCost, serializeDefinition, status]);

  const run = useCallback(async () => {
    setRunning(true);
    setRunState("running");
    setLogs([]);
    setLogsOpen(true);
    setRunCredits(0);
    setNodes((current) => current.map((item) => ({ ...item, data: { ...item.data, status: undefined } })));

    let id = currentId;
    if (!id) {
      id = await save();
      if (!id) {
        setRunning(false);
        setRunState("idle");
        return;
      }
    }

    try {
      const response = await fetch(`/api/workflows/${id}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ definition: serializeDefinition() }),
      });
      const json = await response.json();

      if (response.status === 402) {
        setUpgrade({ open: true, required: json.required, remaining: json.remaining });
        setRunning(false);
        setRunState("idle");
        setLogsOpen(false);
        return;
      }
      if (!response.ok) throw new Error(json.error ?? "Workflow run failed");

      const runLogs: RunLogEntry[] = json.logs ?? [];
      for (const log of runLogs) {
        await sleep(380);
        setLogs((current) => [...current, log]);
        setNodes((current) =>
          current.map((item) =>
            item.id === log.nodeId ? { ...item, data: { ...item.data, status: log.status } } : item,
          ),
        );
      }

      const failed = (json.run?.status ?? "success") === "failed";
      setRunState(failed ? "failed" : "success");
      setRunCredits(json.creditsUsed ?? 0);
      if (json.creditWarning) {
        toast.warning("Credit ledger warning", { description: json.creditWarning });
      }
      if (demo && id) {
        const nextRuns = stats.current.runCount + 1;
        const previousWins = (stats.current.successRate / 100) * stats.current.runCount;
        stats.current = {
          runCount: nextRuns,
          successRate: Number((((previousWins + (failed ? 0 : 1)) / nextRuns) * 100).toFixed(2)),
          creditsUsed: stats.current.creditsUsed + (json.creditsUsed ?? 0),
        };
        const stored = getDemoWorkflow(id);
        if (stored) {
          saveDemoWorkflow({ ...stored, ...stats.current, updatedAt: new Date().toISOString() });
        }
      }
      if (failed) {
        toast.error("Workflow run failed", { description: "Check the execution log for the failing step." });
      } else {
        toast.success("Workflow ran successfully", {
          description: `${json.creditsUsed ?? 0} credits used${demo ? " · simulated in demo" : ""}`,
        });
      }
      if (json.creditsRemaining !== undefined && json.creditsRemaining !== null) {
        // Surface balance changes without a full reload.
        setUpgrade((current) => ({ ...current, remaining: json.creditsRemaining }));
      }
    } catch (error) {
      setRunState("failed");
      toast.error("Run failed", { description: error instanceof Error ? error.message : "Try again" });
    } finally {
      setRunning(false);
    }
  }, [currentId, demo, save, serializeDefinition, setNodes]);

  const clearRun = useCallback(() => {
    setLogs([]);
    setRunState("idle");
    setRunCredits(0);
    setNodes((current) => current.map((item) => ({ ...item, data: { ...item.data, status: undefined } })));
  }, [setNodes]);

  const settingsPanel = (
    <NodeSettings
      node={selectedNode as { id: string; data: FlowNodeData } | null}
      workflowId={demo ? null : currentId}
      demo={demo}
      workflow={{ name, description, status }}
      nodeCount={nodes.length}
      aiNodeCount={aiNodeCount}
      onUpdateNode={updateNodeData}
      onDeleteNode={deleteNode}
      onWorkflowChange={(patch) => {
        if (patch.name !== undefined) setName(patch.name);
        if (patch.description !== undefined) setDescription(patch.description);
        if (patch.status !== undefined) setStatus(patch.status);
      }}
      onClose={() => {
        setSelectedId(null);
        setMobilePanel(null);
      }}
    />
  );

  return (
    <div className="-mx-4 -my-6 flex h-[calc(100svh-4rem)] min-h-[620px] flex-col overflow-hidden bg-[#f7f8fa] sm:-mx-6 lg:-mx-8">
      {/* Toolbar */}
      <div className="flex h-14 shrink-0 items-center gap-2 border-b border-black/[0.07] bg-[#fbfbfc]/95 px-3 backdrop-blur sm:px-4">
        <Button asChild variant="ghost" size="icon" className="h-8 w-8">
          <Link href="/dashboard/workflows" aria-label="Back to workflows">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>

        <div className="hidden h-7 w-7 place-items-center rounded-lg border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] sm:grid">
          <WorkflowIcon className="h-3.5 w-3.5 text-[#187adc]" />
        </div>

        <div className="flex min-w-0 flex-col">
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-label="Workflow name"
            className="w-[150px] rounded border-0 bg-transparent text-xs font-semibold outline-none ring-0 transition-colors focus:bg-[#f7f8fa] focus:px-1 sm:w-auto sm:max-w-[280px] sm:text-[13px]"
          />
          <div className="flex items-center gap-1.5 text-[9px] text-muted-foreground">
            <Cloud className="h-2.5 w-2.5" />
            {currentId ? "Saved" : "Unsaved"} · {nodes.length} nodes
          </div>
        </div>

        <Badge
          variant={status === "active" ? "success" : status === "paused" ? "warning" : "secondary"}
          className="ml-1 hidden capitalize sm:inline-flex"
        >
          {status}
        </Badge>

        <div className="ml-auto flex items-center gap-1.5">
          <Badge variant="violet" className="hidden items-center gap-1 md:inline-flex">
            <Zap className="h-2.5 w-2.5" /> {runCost} cr / run
          </Badge>

          <Sheet open={mobilePanel === "palette"} onOpenChange={(open) => setMobilePanel(open ? "palette" : null)}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="h-8 w-8 lg:hidden" aria-label="Node palette">
                <Sparkles className="h-3.5 w-3.5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[280px] p-0">
              <SheetTitle className="sr-only">Node palette</SheetTitle>
              <NodePalette onAdd={(definition) => addNodeAt(definition)} onDragStart={onDragStart} />
            </SheetContent>
          </Sheet>

          <Sheet open={mobilePanel === "settings"} onOpenChange={(open) => setMobilePanel(open ? "settings" : null)}>
            <SheetTrigger asChild>
              <Button variant="outline" size="icon" className="h-8 w-8 xl:hidden" aria-label="Node settings">
                <Settings2 className="h-3.5 w-3.5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[320px] p-0">
              <SheetTitle className="sr-only">Node settings</SheetTitle>
              {settingsPanel}
            </SheetContent>
          </Sheet>

          <Button variant="outline" size="sm" onClick={save} disabled={saving} className="h-8">
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Save</span>
          </Button>

          <Button size="sm" onClick={run} disabled={running} className="h-8">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{running ? "Running" : "Run"}</span>
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <aside className="hidden w-[228px] shrink-0 border-r border-black/[0.06] bg-[#fbfbfc]/70 lg:block">
          <NodePalette onAdd={(definition) => addNodeAt(definition)} onDragStart={onDragStart} />
        </aside>

        <div className="relative min-w-0 flex-1" onDrop={onDrop} onDragOver={(event) => event.preventDefault()}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={(_, item) => setSelectedId(item.id)}
            onPaneClick={() => setSelectedId(null)}
            onNodesDelete={() => setSelectedId(null)}
            nodeTypes={nodeTypes}
            fitView
            fitViewOptions={{ padding: 0.25, maxZoom: 1 }}
            minZoom={0.25}
            maxZoom={1.6}
            proOptions={{ hideAttribution: true }}
            className="bg-transparent"
            defaultEdgeOptions={{ type: "smoothstep" }}
            deleteKeyCode={["Backspace", "Delete"]}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="rgba(255,255,255,.13)" />
            <Controls showInteractive={false} className="!bottom-4 !left-4" />
            <MiniMap
              className="!bottom-4 !right-4 hidden !h-[90px] !w-[140px] md:block"
              nodeColor={(item) => {
                const kind = (item.data as FlowNodeData)?.kind;
                return kind === "trigger"
                  ? "#38bdf8"
                  : kind === "ai"
                    ? "#a78bfa"
                    : kind === "condition"
                      ? "#fbbf24"
                      : kind === "loop"
                        ? "#34d399"
                        : "#818cf8";
              }}
              maskColor="rgba(7,7,15,.7)"
            />
          </ReactFlow>

          {nodes.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-2">
              <span className="grid h-12 w-12 place-items-center rounded-2xl border border-black/[0.08] bg-[#f7f8fa]">
                <Zap className="h-5 w-5 text-[#187adc]" />
              </span>
              <p className="text-sm font-medium">Drag a trigger onto the canvas</p>
              <p className="text-xs text-muted-foreground">Every workflow starts with one trigger node.</p>
            </div>
          )}

          <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-full border border-black/[0.06] bg-[#f7f8fa]/80 px-3 py-1 text-[9px] text-muted-foreground backdrop-blur">
            Drag to move · scroll to zoom · connect handles to link steps
          </div>
        </div>

        <aside className="hidden w-[318px] shrink-0 border-l border-black/[0.06] bg-[#fbfbfc]/70 xl:block">
          {settingsPanel}
        </aside>
      </div>

      <ExecutionLogs
        logs={logs}
        state={runState}
        credits={runCredits}
        open={logsOpen}
        onToggle={() => setLogsOpen((value) => !value)}
        onClear={clearRun}
        demo={demo}
      />

      <UpgradeDialog
        open={upgrade.open}
        onOpenChange={(open) => setUpgrade((current) => ({ ...current, open }))}
        actionLabel="workflow run"
        required={upgrade.required}
        remaining={upgrade.remaining}
      />
    </div>
  );
}

export function WorkflowBuilder({
  workflow,
  demo,
  workflowId,
}: {
  workflow: Workflow | null;
  demo: boolean;
  workflowId: string;
}) {
  return (
    <ReactFlowProvider>
      <BuilderInner workflow={workflow} demo={demo} workflowId={workflowId} />
    </ReactFlowProvider>
  );
}
