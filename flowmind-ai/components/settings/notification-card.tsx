"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { api } from "@/lib/client-api";
import { NOTIFICATION_DEFAULTS, type NotificationKey } from "@/lib/notification-options";

const OPTIONS: Record<NotificationKey, [string, string]> = {
  workflow_failures: ["Workflow failure alerts", "When a webhook, form or scheduled run fails (at most hourly per workflow)."],
  credits: ["Low credit alerts", "When this month's credits pass 80%, and again when they run out."],
  campaign_reports: ["Campaign delivery reports", "A summary when a campaign finishes sending."],
  agent_tasks: ["Agent task results", "The output of every AI agent task."],
  weekly_digest: ["Weekly digest", "Runs, credits, replies, emails and new contacts, every Monday. Needs the cron job."],
};

export function NotificationCard({ demo, canManage, email }: { demo: boolean; canManage: boolean; email: string }) {
  const [prefs, setPrefs] = useState<Record<NotificationKey, boolean>>({ ...NOTIFICATION_DEFAULTS });
  const [canSend, setCanSend] = useState(true);

  useEffect(() => {
    if (demo) return;
    api("/api/notifications")
      .then((data) => {
        setPrefs(data.prefs);
        setCanSend(data.canSend);
      })
      .catch((error) => toast.error((error as Error).message));
  }, [demo]);

  async function toggle(key: NotificationKey, enabled: boolean) {
    setPrefs((current) => ({ ...current, [key]: enabled }));
    try {
      await api("/api/notifications", "PATCH", { key, enabled });
    } catch (error) {
      setPrefs((current) => ({ ...current, [key]: !enabled }));
      toast.error((error as Error).message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email notifications</CardTitle>
        <CardDescription>Sent to the workspace owners ({email}).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        {!canSend ? <p className="rounded-lg bg-amber-50 p-2 text-[11px] text-amber-800">No email sender is set up yet, so nothing can be sent. Add one under Tools Hub → Email.</p> : null}
        {(Object.keys(OPTIONS) as NotificationKey[]).map((key) => (
          <div key={key} className="flex items-start justify-between gap-3 rounded-xl px-2 py-3">
            <div>
              <p className="text-xs font-medium">{OPTIONS[key][0]}</p>
              <p className="text-[10px] leading-relaxed text-muted-foreground">{OPTIONS[key][1]}</p>
            </div>
            <Switch checked={prefs[key]} disabled={demo || !canManage} onCheckedChange={(value) => toggle(key, value)} aria-label={OPTIONS[key][0]} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
