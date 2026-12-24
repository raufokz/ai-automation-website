"use client";

import { AlertTriangle, Check, ChevronDown, ChevronUp, Loader2, Terminal, X, Zap } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn, formatNumber } from "@/lib/utils";
import type { RunLogEntry } from "@/lib/types";

export function ExecutionLogs({
  logs,
  state,
  credits,
  open,
  onToggle,
  onClear,
  demo,
}: {
  logs: RunLogEntry[];
  state: "idle" | "running" | "success" | "failed";
  credits: number;
  open: boolean;
  onToggle: () => void;
  onClear: () => void;
  demo: boolean;
}) {
  const statusMeta = {
    idle: { label: "No run yet", color: "text-muted-foreground", icon: Terminal },
    running: { label: "Running…", color: "text-[#187adc]", icon: Loader2 },
    success: { label: "Run succeeded", color: "text-emerald-600", icon: Check },
    failed: { label: "Run failed", color: "text-red-300", icon: X },
  }[state];
  const StatusIcon = statusMeta.icon;

  return (
    <div className={cn("border-t border-black/[0.07] bg-[#fbfbfc]/95", open ? "h-[240px]" : "h-10")}>
      <button
        onClick={onToggle}
        className="flex h-10 w-full items-center gap-2 px-4 text-left transition-colors hover:bg-[#fbfbfc]"
      >
        <Terminal className="h-3.5 w-3.5 text-[#187adc]" />
        <span className="text-[11px] font-medium">Execution logs</span>
        {logs.length > 0 && (
          <Badge variant="secondary" className="text-[8px]">
            {logs.length} steps
          </Badge>
        )}
        <span className={cn("ml-1 flex items-center gap-1 text-[10px]", statusMeta.color)}>
          <StatusIcon className={cn("h-3 w-3", state === "running" && "animate-spin")} />
          {statusMeta.label}
        </span>
        {demo && (
          <Badge variant="warning" className="ml-1 hidden text-[8px] sm:inline-flex">
            Simulated in demo
          </Badge>
        )}
        <span className="ml-auto flex items-center gap-2 text-[10px] text-muted-foreground">
          {credits > 0 && (
            <span className="flex items-center gap-1 text-[#5f5fd0]">
              <Zap className="h-3 w-3" /> {formatNumber(credits)} credits used
            </span>
          )}
          {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
        </span>
      </button>

      {open && (
        <div className="h-[200px] overflow-y-auto border-t border-black/[0.06] p-3 scrollbar-thin">
          {logs.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-1 text-center">
              <p className="text-[11px] text-muted-foreground">
                Run the workflow to see per-step logs, timings and credit usage.
              </p>
              <p className="text-[9px] text-muted-foreground/60">
                Logs are persisted to workflow_runs for the last 30 days.
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              {logs.map((log, index) => (
                <div
                  key={`${log.id}-${index}`}
                  className="flex items-center gap-2 rounded-md border border-black/[0.05] bg-[#fbfbfc] px-2.5 py-1.5 font-mono text-[10px]"
                >
                  <span
                    className={cn(
                      "grid h-4 w-4 shrink-0 place-items-center rounded-full",
                      log.status === "success" && "bg-emerald-500/15 text-emerald-600",
                      log.status === "failed" && "bg-red-500/15 text-red-300",
                      log.status === "running" && "bg-[#3f7bf7]/[0.1] text-[#187adc]",
                      log.status === "skipped" && "bg-amber-500/15 text-amber-300",
                    )}
                  >
                    {log.status === "success" ? (
                      <Check className="h-2.5 w-2.5" />
                    ) : log.status === "failed" ? (
                      <X className="h-2.5 w-2.5" />
                    ) : log.status === "skipped" ? (
                      <AlertTriangle className="h-2.5 w-2.5" />
                    ) : (
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    )}
                  </span>
                  <span className="w-28 shrink-0 truncate text-muted-foreground">{log.label}</span>
                  <span className="flex-1 truncate text-foreground/80">{log.message}</span>
                  {log.credits > 0 && (
                    <span className="shrink-0 rounded-full border border-violet-400/20 bg-violet-500/10 px-1.5 py-0.5 text-[8px] text-[#5f5fd0]">
                      {log.credits} cr
                    </span>
                  )}
                  <span className="w-12 shrink-0 text-right text-muted-foreground">{log.durationMs}ms</span>
                </div>
              ))}
              {state === "running" && (
                <div className="flex items-center gap-2 rounded-md border border-[#3f7bf7]/15 bg-indigo-500/[0.05] px-2.5 py-1.5 font-mono text-[10px] text-[#187adc]">
                  <Loader2 className="h-2.5 w-2.5 animate-spin" /> Executing next step…
                </div>
              )}
            </div>
          )}
        </div>
      )}
      {open && logs.length > 0 && (
        <div className="absolute bottom-[204px] right-4 hidden">
          <Button variant="ghost" size="sm" onClick={onClear}>
            Clear
          </Button>
        </div>
      )}
    </div>
  );
}
