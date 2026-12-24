"use client";

import { useMemo, useState } from "react";
import { GripVertical, Plus, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { NODE_CATEGORIES, type NodeDefinition } from "@/lib/workflow-catalog";
import { cn } from "@/lib/utils";

export function NodePalette({
  onAdd,
  onDragStart,
}: {
  onAdd: (definition: NodeDefinition) => void;
  onDragStart: (event: React.DragEvent, definition: NodeDefinition) => void;
}) {
  const [query, setQuery] = useState("");

  const categories = useMemo(() => {
    if (!query.trim()) return NODE_CATEGORIES;
    const q = query.toLowerCase();
    return NODE_CATEGORIES.map((category) => ({
      ...category,
      items: category.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          category.label.toLowerCase().includes(q),
      ),
    })).filter((category) => category.items.length > 0);
  }, [query]);

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-black/[0.06] p-3">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Node palette</p>
        <div className="relative mt-2">
          <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search nodes…"
            className="h-8 pl-8 text-xs"
          />
        </div>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-3 scrollbar-thin">
        {categories.map((category) => (
          <div key={category.label}>
            <div className="mb-1.5 flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{category.label}</p>
              <span className="text-[9px] text-muted-foreground/50">{category.hint}</span>
            </div>
            <div className="space-y-1">
              {category.items.map((item) => (
                <div
                  key={item.subtype}
                  draggable
                  onDragStart={(event) => onDragStart(event, item)}
                  className="group flex cursor-grab items-center gap-2 rounded-lg border border-black/[0.06] bg-[#fbfbfc] p-2 transition-colors hover:border-[#3f7bf7]/25 hover:bg-black/[0.03] active:cursor-grabbing"
                >
                  <GripVertical className="h-3 w-3 shrink-0 text-muted-foreground/30" />
                  <span
                    className={cn(
                      "grid h-7 w-7 shrink-0 place-items-center rounded-md border",
                      item.kind === "trigger" && "border-sky-400/20 bg-sky-500/10 text-sky-300",
                      item.kind === "action" && "border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]",
                      item.kind === "ai" && "border-violet-400/20 bg-violet-500/10 text-[#5f5fd0]",
                      item.kind === "condition" && "border-amber-400/20 bg-amber-500/10 text-amber-300",
                      item.kind === "delay" && "border-slate-400/20 bg-slate-500/10 text-slate-300",
                      item.kind === "loop" && "border-emerald-200 bg-emerald-50 text-emerald-600",
                    )}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium">{item.label}</p>
                    <p className="truncate text-[9px] text-muted-foreground">{item.description}</p>
                  </div>
                  <button
                    onClick={() => onAdd(item)}
                    aria-label={`Add ${item.label} node`}
                    className="grid h-5 w-5 shrink-0 place-items-center rounded border border-black/[0.08] bg-[#f9fafb] text-muted-foreground opacity-0 transition-opacity hover:text-[#1f2a47] group-hover:opacity-100"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        ))}
        {categories.length === 0 && (
          <p className="px-2 py-6 text-center text-[11px] text-muted-foreground">No nodes match “{query}”.</p>
        )}
      </div>

      <div className="border-t border-black/[0.06] p-3">
        <div className="rounded-lg border border-[#3f7bf7]/15 bg-[#3f7bf7]/[0.05] p-2.5">
          <p className="text-[10px] font-medium text-[#187adc]">Credit cost</p>
          <p className="mt-1 text-[9px] leading-relaxed text-muted-foreground">
            AI nodes cost <span className="text-[#5f5fd0]">5 credits</span> per run. Triggers, actions,
            conditions and delays are free.
          </p>
          <Badge variant="violet" className="mt-2 text-[8px]">
            AI nodes capped by plan
          </Badge>
        </div>
      </div>
    </div>
  );
}
