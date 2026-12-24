import { NextResponse } from "next/server";
import { deliverCampaign, sendFollowUps } from "@/lib/campaign-sender";
import { createDbAdminClient } from "@/lib/db/client";
import type { Campaign, WorkspaceContext } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Scheduled campaign worker.
 *
 * Point a cron job (Vercel Cron, GitHub Actions, cron-job.org) at this route
 * with `Authorization: Bearer $CRON_SECRET`. It delivers campaigns whose
 * `send_at` has passed and reports an honest count. Demo mode is never handled
 * here because demo campaigns live in the browser.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "cron_not_configured", message: "Set CRON_SECRET to enable the campaign worker." },
      { status: 503 },
    );
  }

  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : request.headers.get("x-cron-secret");
  if (token !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const db = createDbAdminClient();
  if (!db) {
    return NextResponse.json(
      { error: "db_unavailable", message: "A MySQL database is required for the campaign worker." },
      { status: 503 },
    );
  }

  const now = new Date().toISOString();
  const columns =
    "id, workspace_id, name, subject, type, status, template_html, audience, recipients, opens, clicks, sequence, send_at, created_at";
  // Due campaigns, unfinished batches, and sent sequences awaiting follow-ups.
  const [due, sending, sequences] = await Promise.all([
    db.from("campaigns").select(columns).eq("status", "scheduled").lte("send_at", now).limit(20),
    db.from("campaigns").select(columns).eq("status", "sending").limit(20),
    db.from("campaigns").select(columns).eq("status", "sent").eq("type", "sequence").order("updated_at").limit(20),
  ]);

  const error = due.error ?? sending.error ?? sequences.error;
  if (error) {
    return NextResponse.json({ error: "query_failed", message: error.message }, { status: 500 });
  }

  const results: { id: string; ok: boolean; status: string; message: string }[] = [];
  for (const row of [...(due.data ?? []), ...(sending.data ?? []), ...(sequences.data ?? [])]) {
    const campaign: Campaign = {
      id: row.id,
      name: row.name,
      subject: row.subject ?? "",
      type: row.type ?? "broadcast",
      status: row.status ?? "scheduled",
      templateHtml: row.template_html ?? "",
      audience: row.audience ?? "All contacts",
      recipients: row.recipients ?? 0,
      opens: row.opens ?? 0,
      clicks: row.clicks ?? 0,
      sequence: row.sequence ?? [],
      // The query already established that it is due.
      sendAt: null,
      createdAt: row.created_at,
    };

    const ctx = {
      demo: false,
      user: { id: "cron", email: "cron@ai-automation.local", name: "Cron worker" },
      workspace: {
        id: row.workspace_id,
        name: "Workspace",
        slug: "workspace",
        planId: "free",
        createdAt: row.created_at,
      },
      role: "owner",
      credits: { used: 0, limit: null, remaining: null },
    } as WorkspaceContext;

    if (campaign.status === "sent") {
      const sent = await sendFollowUps(ctx, campaign);
      // Move it to the back of the queue so every sequence gets a turn.
      await db.from("campaigns").update({ updated_at: new Date().toISOString() }).eq("id", row.id);
      if (sent) results.push({ id: row.id, ok: true, status: "sent", message: `Sent ${sent} follow-up email(s).` });
    } else {
      const result = await deliverCampaign(ctx, campaign);
      results.push({ id: row.id, ok: result.ok, status: result.status, message: result.message });
    }
  }

  return NextResponse.json({ processed: results.length, results });
}
