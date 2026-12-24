"use client";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { DailyUsage } from "@/lib/types";
import { formatCompact, formatNumber } from "@/lib/utils";

const axisStyle = { fontSize: 10, fill: "rgba(148,163,184,.65)" };

function ChartTooltip({
  active,
  payload,
  label,
  suffix,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-black/[0.08] bg-white/95 px-3 py-2 shadow-2xl backdrop-blur">
      <p className="mb-1 text-[10px] font-medium text-muted-foreground">{label}</p>
      {payload.map((item) => (
        <div key={item.name} className="flex items-center gap-2 text-[11px]">
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
          <span className="text-muted-foreground">{item.name}</span>
          <span className="ml-auto font-medium">
            {formatNumber(item.value ?? 0)}
            {suffix ?? ""}
          </span>
        </div>
      ))}
    </div>
  );
}

export function CreditsAreaChart({ data, height = 240 }: { data: DailyUsage[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <defs>
          <linearGradient id="creditsFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#818cf8" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#818cf8" stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="rgba(255,255,255,.05)" vertical={false} />
        <XAxis dataKey="date" tick={axisStyle} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={axisStyle} tickLine={false} axisLine={false} tickFormatter={(value) => formatCompact(value)} />
        <Tooltip content={<ChartTooltip suffix=" credits" />} cursor={{ stroke: "rgba(255,255,255,.1)" }} />
        <Area
          type="monotone"
          dataKey="credits"
          name="Credits"
          stroke="#a5b4fc"
          strokeWidth={2}
          fill="url(#creditsFill)"
          dot={false}
          activeDot={{ r: 4, fill: "#c4b5fd", stroke: "#0b0b16", strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function RunsBarChart({ data, height = 240 }: { data: DailyUsage[]; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid stroke="rgba(255,255,255,.05)" vertical={false} />
        <XAxis dataKey="date" tick={axisStyle} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={axisStyle} tickLine={false} axisLine={false} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(255,255,255,.04)" }} />
        <Bar dataKey="runs" name="Runs" fill="#a78bfa" radius={[4, 4, 0, 0]} maxBarSize={20} />
        <Bar dataKey="messages" name="Messages" fill="#38bdf8" radius={[4, 4, 0, 0]} maxBarSize={20} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CreditDonut({
  data,
  height = 220,
}: {
  data: { name: string; value: number; color: string }[];
  height?: number;
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0);
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="name"
            innerRadius={58}
            outerRadius={80}
            paddingAngle={3}
            stroke="none"
          >
            {data.map((entry) => (
              <Cell key={entry.name} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip content={<ChartTooltip suffix=" credits" />} />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-lg font-semibold">{formatCompact(total)}</span>
        <span className="text-[10px] text-muted-foreground">credits used</span>
      </div>
    </div>
  );
}

export function EmailPerformanceChart({
  data,
  height = 240,
}: {
  data: { date: string; emails: number; messages: number }[];
  height?: number;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
        <CartesianGrid stroke="rgba(255,255,255,.05)" vertical={false} />
        <XAxis dataKey="date" tick={axisStyle} tickLine={false} axisLine={false} interval="preserveStartEnd" />
        <YAxis tick={axisStyle} tickLine={false} axisLine={false} tickFormatter={(value) => formatCompact(value)} />
        <Tooltip content={<ChartTooltip />} />
        <Legend wrapperStyle={{ fontSize: 10, color: "rgba(148,163,184,.8)" }} iconType="circle" iconSize={6} />
        <Line type="monotone" dataKey="emails" name="Emails" stroke="#e879f9" strokeWidth={2} dot={false} />
        <Line type="monotone" dataKey="messages" name="Chat messages" stroke="#38bdf8" strokeWidth={2} dot={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}
