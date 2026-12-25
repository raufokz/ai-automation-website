"use client";

import { useState } from "react";
import { Copy, Gauge, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { cn, copyToClipboard } from "@/lib/utils";

interface Group {
  label: string;
  keywords: string[];
}

interface Speed {
  url: string;
  scores: { name: string; score: number }[];
  metrics: [string, string][];
  fixes: string[];
}

export function KeywordTools() {
  const [seed, setSeed] = useState("");
  const [country, setCountry] = useState("us");
  const [groups, setGroups] = useState<Group[]>([]);
  const [url, setUrl] = useState("");
  const [speed, setSpeed] = useState<Speed | null>(null);
  const [busy, setBusy] = useState<"keywords" | "speed" | null>(null);

  async function run(kind: "keywords" | "speed", event: React.FormEvent) {
    event.preventDefault();
    setBusy(kind);
    try {
      if (kind === "keywords") {
        setGroups((await api<{ groups: Group[] }>(`/api/tools/keywords?${new URLSearchParams({ q: seed, gl: country })}`)).groups);
      } else {
        setSpeed(await api<Speed>(`/api/tools/pagespeed?${new URLSearchParams({ url })}`));
      }
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const total = groups.reduce((sum, group) => sum + group.keywords.length, 0);

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <Card className="space-y-3 p-4">
        <div>
          <p className="text-sm font-semibold text-[#1f2a47]">Keyword ideas</p>
          <p className="text-xs text-slate-500">What people type into Google about a topic. Free; no search volumes.</p>
        </div>
        <form onSubmit={(event) => run("keywords", event)} className="flex gap-2">
          <Input value={seed} onChange={(event) => setSeed(event.target.value)} placeholder="email marketing" className="text-xs" />
          <select aria-label="Country" value={country} onChange={(event) => setCountry(event.target.value)} className="rounded-xl border border-black/10 bg-white px-2 text-xs">
            {["us", "pk", "gb", "ae", "sa", "in", "ca", "au"].map((code) => (
              <option key={code} value={code}>
                {code.toUpperCase()}
              </option>
            ))}
          </select>
          <Button type="submit" size="sm" disabled={busy !== null || seed.trim().length < 2}>
            {busy === "keywords" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} Find
          </Button>
        </form>
        {total ? (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void copyToClipboard(groups.flatMap((group) => group.keywords).join("\n"));
                toast.success(`${total} keywords copied`);
              }}
            >
              <Copy className="h-3.5 w-3.5" /> Copy all {total}
            </Button>
            <div className="max-h-80 space-y-3 overflow-y-auto">
              {groups.map((group) => (
                <div key={group.label}>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{group.label}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.keywords.map((word) => (
                      <span key={word} className="rounded-lg bg-slate-100 px-2 py-1 text-xs text-[#1f2a47]">
                        {word}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </Card>

      <Card className="space-y-3 p-4">
        <div>
          <p className="text-sm font-semibold text-[#1f2a47]">Page speed (mobile)</p>
          <p className="text-xs text-slate-500">Google PageSpeed Insights scores and the biggest fixes. Needs a free Google API key on the server; takes up to a minute.</p>
        </div>
        <form onSubmit={(event) => run("speed", event)} className="flex gap-2">
          <Input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://example.com" className="text-xs" />
          <Button type="submit" size="sm" disabled={busy !== null || url.trim().length < 4}>
            {busy === "speed" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Gauge className="h-3.5 w-3.5" />} Test
          </Button>
        </form>
        {speed ? (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {speed.scores.map((item) => (
                <div key={item.name} className="rounded-xl border border-black/[0.07] p-2 text-center">
                  <p className={cn("text-xl font-semibold", item.score >= 90 ? "text-emerald-600" : item.score >= 50 ? "text-amber-600" : "text-red-600")}>{item.score}</p>
                  <p className="text-[10px] text-slate-500">{item.name}</p>
                </div>
              ))}
            </div>
            <ul className="space-y-0.5 text-xs text-slate-600">
              {speed.metrics.map(([name, value]) => (
                <li key={name}>
                  {name}: <strong>{value}</strong>
                </li>
              ))}
            </ul>
            {speed.fixes.length ? (
              <ul className="list-disc space-y-0.5 pl-4 text-xs text-slate-600">
                {speed.fixes.map((fix) => (
                  <li key={fix}>{fix}</li>
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </Card>
    </div>
  );
}
