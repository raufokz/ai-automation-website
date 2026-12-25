"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { cn } from "@/lib/utils";

type Top = { name: string; count: number }[];
interface Stats {
  views: number;
  visitors: number;
  series: { day: string; views: number; visitors: number }[];
  pages: Top;
  referrers: Top;
  devices: Top;
  events: Top;
}

function TopList({ title, items, empty }: { title: string; items: Top; empty: string }) {
  return (
    <Card className="p-4">
      <p className="mb-2 text-xs font-semibold">{title}</p>
      {items.length === 0 ? <p className="text-xs text-muted-foreground">{empty}</p> : null}
      {items.map((item) => (
        <div key={item.name} className="flex justify-between gap-3 border-b border-black/[0.05] py-1.5 text-xs last:border-0">
          <span className="truncate">{item.name}</span>
          <span className="tabular-nums text-muted-foreground">{Number(item.count).toLocaleString("en-US")}</span>
        </div>
      ))}
    </Card>
  );
}

export function WebAnalyticsView() {
  const [sites, setSites] = useState<{ id: string; name: string; domain: string }[] | null>(null);
  const [siteId, setSiteId] = useState("");
  const [days, setDays] = useState(7);
  const [stats, setStats] = useState<Stats | null>(null);
  const [domain, setDomain] = useState("");

  const loadSites = useCallback(async () => {
    try {
      const data = await api("/api/sites");
      setSites(data.sites);
      setSiteId((current) => (data.sites.some((s: { id: string }) => s.id === current) ? current : (data.sites[0]?.id ?? "")));
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, []);

  const loadStats = useCallback(async () => {
    if (!siteId) return setStats(null);
    try {
      setStats(await api(`/api/sites/${siteId}?days=${days}`));
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, [siteId, days]);

  useEffect(() => void loadSites(), [loadSites]);
  useEffect(() => void loadStats(), [loadStats]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    try {
      const data = await api("/api/sites", "POST", { domain });
      setDomain("");
      setSiteId(data.id);
      await loadSites();
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  async function remove() {
    if (!window.confirm("Remove this website and all of its statistics?")) return;
    await api(`/api/sites/${siteId}`, "DELETE").catch((error) => toast.error((error as Error).message));
    setSiteId("");
    void loadSites();
  }

  const snippet = siteId && typeof window !== "undefined" ? `<script defer src="${window.location.origin}/a.js" data-site="${siteId}"></script>` : "";
  const peak = Math.max(1, ...(stats?.series.map((d) => d.views) ?? [1]));

  return (
    <div>
      <PageHeader title="Website analytics" description="Visitors, pages and referrers for your own websites. This counter sets no cookies on your visitors." />
      <Card className="mb-4 flex flex-wrap items-center gap-2 p-3">
        {sites?.map((site) => (
          <Button key={site.id} size="sm" variant={site.id === siteId ? "default" : "outline"} onClick={() => setSiteId(site.id)}>
            {site.domain}
          </Button>
        ))}
        <form onSubmit={add} className="flex gap-2">
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourwebsite.com" aria-label="Website domain" className="h-8 w-48 text-xs" />
          <Button size="sm" type="submit" variant="outline">
            Add website
          </Button>
        </form>
      </Card>

      {!siteId ? (
        <Card className="p-6 text-sm text-muted-foreground">Add your website to get a tracking code.</Card>
      ) : (
        <div className="space-y-4">
          <Card className="space-y-2 p-4">
            <p className="text-xs">Paste this before &lt;/body&gt; on every page of your website:</p>
            <div className="flex items-start gap-2">
              <code className="min-w-0 flex-1 break-all rounded-lg bg-[#f4f5f7] p-2 text-[11px]">{snippet}</code>
              <Button size="sm" variant="outline" onClick={() => navigator.clipboard.writeText(snippet).then(() => toast.success("Copied"))} aria-label="Copy code">
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
            <p className="text-[11px] text-muted-foreground">To count an action, call window.aiTrack(&quot;signup&quot;) in your page.</p>
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            {[1, 7, 30, 90].map((value) => (
              <button
                key={value}
                onClick={() => setDays(value)}
                className={cn("rounded-full border px-3 py-1 text-xs", days === value ? "border-[#3f7bf7] bg-[#3f7bf7]/10" : "border-black/[0.08]")}
              >
                {value === 1 ? "24 hours" : `${value} days`}
              </button>
            ))}
            <Button size="sm" variant="ghost" onClick={loadStats}>
              <RefreshCw className="h-3.5 w-3.5" /> Refresh
            </Button>
            <Button size="sm" variant="ghost" onClick={remove} className="ml-auto text-red-500">
              <Trash2 className="h-3.5 w-3.5" /> Remove website
            </Button>
          </div>

          {stats ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Card className="p-4">
                  <p className="text-[10px] uppercase text-muted-foreground">Page views</p>
                  <p className="text-2xl font-semibold">{stats.views.toLocaleString("en-US")}</p>
                </Card>
                <Card className="p-4">
                  <p className="text-[10px] uppercase text-muted-foreground">Visitors (counted per day)</p>
                  <p className="text-2xl font-semibold">{stats.visitors.toLocaleString("en-US")}</p>
                </Card>
              </div>
              {stats.series.length ? (
                <Card className="p-4">
                  <div className="flex h-32 items-end gap-1">
                    {stats.series.map((day) => (
                      <div key={day.day} title={`${day.day}: ${day.views} views, ${day.visitors} visitors`} className="min-w-[3px] flex-1 rounded-t bg-[#3f7bf7]/70" style={{ height: `${(day.views / peak) * 100}%` }} />
                    ))}
                  </div>
                </Card>
              ) : null}
              <div className="grid gap-4 md:grid-cols-2">
                <TopList title="Pages" items={stats.pages} empty="No visits yet. Add the code to your website." />
                <TopList title="Came from" items={stats.referrers} empty="Only direct visits so far." />
                <TopList title="Devices" items={stats.devices} empty="Nothing yet." />
                <TopList title="Actions" items={stats.events} empty="No actions tracked yet." />
              </div>
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
