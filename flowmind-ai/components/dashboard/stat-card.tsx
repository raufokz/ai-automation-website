import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  trend,
  trendLabel,
  tone = "indigo",
  progress,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ElementType;
  trend?: number;
  trendLabel?: string;
  tone?: "indigo" | "violet" | "emerald" | "amber" | "sky" | "fuchsia";
  progress?: number;
}) {
  const tones = {
    indigo: "from-[#3f7bf7]/15 to-[#3f7bf7]/[0.03] text-[#187adc] border-[#3f7bf7]/20",
    violet: "from-[#8383eb]/15 to-[#8383eb]/[0.03] text-[#5f5fd0] border-[#8383eb]/20",
    emerald: "from-[#22c55e]/15 to-[#22c55e]/[0.03] text-[#149447] border-[#22c55e]/20",
    amber: "from-amber-500/15 to-amber-500/[0.03] text-amber-700 border-amber-400/25",
    sky: "from-sky-500/15 to-sky-500/[0.03] text-sky-700 border-sky-400/25",
    fuchsia: "from-fuchsia-500/15 to-fuchsia-500/[0.03] text-fuchsia-700 border-fuchsia-400/25",
  };
  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">{label}</p>
          <p className="mt-2 font-display text-2xl font-semibold tracking-[-0.03em] text-[#1f2a47]">{value}</p>
          {hint ? <p className="mt-1 text-[11px] text-slate-500">{hint}</p> : null}
        </div>
        <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl border bg-gradient-to-b", tones[tone])}>
          <Icon className="h-4 w-4" />
        </span>
      </div>
      {typeof trend === "number" || trendLabel ? (
        <div className="mt-3 flex items-center gap-1.5 text-[11px]">
          {typeof trend === "number" ? (
            <>
              {trend >= 0 ? (
                <ArrowUpRight className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <ArrowDownRight className="h-3.5 w-3.5 text-rose-500" />
              )}
              <span className={trend >= 0 ? "text-emerald-600" : "text-rose-500"}>
                {trend >= 0 ? "+" : ""}
                {trend}%
              </span>
            </>
          ) : null}
          <span className="text-slate-400">{trendLabel ?? "vs last month"}</span>
        </div>
      ) : null}
      {typeof progress === "number" ? (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-[linear-gradient(90deg,#187adc,#8383eb)] transition-all"
              style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
            />
          </div>
        </div>
      ) : null}
    </Card>
  );
}
