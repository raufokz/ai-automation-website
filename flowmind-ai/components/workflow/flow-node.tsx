"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { findNodeDefinition, KIND_STYLES } from "@/lib/workflow-catalog";
import type { WorkflowNodeData } from "@/lib/types";

export type FlowNodeData = WorkflowNodeData & {
  status?: "running" | "success" | "failed" | "skipped";
};

export type FlowNodeType = {
  id: string;
  type: "ai-automation";
  position: { x: number; y: number };
  data: FlowNodeData;
};

const statusStyles = {
  running: { icon: Loader2, className: "text-[#187adc] animate-spin", ring: "ring-indigo-400/50" },
  success: { icon: Check, className: "text-emerald-600", ring: "ring-emerald-400/40" },
  failed: { icon: X, className: "text-red-300", ring: "ring-red-400/40" },
  skipped: { icon: AlertTriangle, className: "text-amber-300", ring: "ring-amber-400/30" },
};

function FlowNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as FlowNodeData;
  const definition = findNodeDefinition(nodeData.subtype);
  const kind = KIND_STYLES[nodeData.kind] ?? KIND_STYLES.action;
  const Icon = definition.icon ?? kind.icon;
  const status = nodeData.status ? statusStyles[nodeData.status] : null;
  const StatusIcon = status?.icon;

  return (
    <div
      className={cn(
        "group relative w-[212px] rounded-xl border bg-white/95 shadow-xl backdrop-blur transition-all",
        kind.border,
        selected && "ring-2 ring-indigo-400/60",
        status && `ring-2 ${status.ring}`,
      )}
    >
      {nodeData.kind !== "trigger" && (
        <Handle
          type="target"
          position={Position.Left}
          className="!h-2.5 !w-2.5 !border-2 !border-[#0b0b16] !bg-indigo-400"
        />
      )}

      <div className="flex items-center gap-2.5 p-3">
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg border", kind.border, kind.bg, kind.text)}>
          <Icon className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[11.5px] font-semibold text-foreground">{nodeData.label}</p>
          <p className="truncate text-[9px] text-muted-foreground">
            {kind.label} · {definition.label}
          </p>
        </div>
        {StatusIcon ? (
          <StatusIcon className={cn("h-3.5 w-3.5 shrink-0", status?.className)} />
        ) : (
          <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", kind.dot)} />
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-black/[0.06] px-3 py-1.5">
        <span className="truncate text-[8.5px] text-muted-foreground">
          {nodeData.description ? String(nodeData.description) : "Configure this step"}
        </span>
        {nodeData.kind === "ai" ? (
          <span className="shrink-0 rounded-full border border-violet-400/20 bg-violet-500/10 px-1.5 py-0.5 text-[8px] font-medium text-[#5f5fd0]">
            5 cr
          </span>
        ) : null}
      </div>

      {nodeData.kind === "condition" ? (
        <>
          <Handle
            id="true"
            type="source"
            position={Position.Right}
            style={{ top: "38%" }}
            className="!h-2.5 !w-2.5 !border-2 !border-[#0b0b16] !bg-emerald-400"
          />
          <Handle
            id="false"
            type="source"
            position={Position.Right}
            style={{ top: "72%" }}
            className="!h-2.5 !w-2.5 !border-2 !border-[#0b0b16] !bg-red-400"
          />
          <span className="pointer-events-none absolute -right-9 top-[30%] text-[8px] text-emerald-600">Yes</span>
          <span className="pointer-events-none absolute -right-8 top-[64%] text-[8px] text-red-300">No</span>
        </>
      ) : (
        nodeData.kind !== "action" || nodeData.subtype !== "send_email" ? (
          <Handle
            type="source"
            position={Position.Right}
            className="!h-2.5 !w-2.5 !border-2 !border-[#0b0b16] !bg-indigo-400"
          />
        ) : (
          <Handle
            type="source"
            position={Position.Right}
            className="!h-2.5 !w-2.5 !border-2 !border-[#0b0b16] !bg-indigo-400"
          />
        )
      )}
    </div>
  );
}

export const FlowNodeRenderer = memo(FlowNodeComponent);
