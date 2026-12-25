import { NextResponse } from "next/server";
import { demoCampaigns } from "@/lib/demo-data";
import { campaignPatchSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Campaign } from "@/lib/types";

export const dynamic = "force-dynamic";

const CAMPAIGN_COLUMNS =
  "id, name, subject, type, status, template_html, audience, recipients, opens, clicks, sequence, send_at, created_at";

function mapCampaign(row: any): Campaign {
  return {
    id: row.id,
    name: row.name,
    subject: row.subject ?? "",
    type: row.type ?? "broadcast",
    status: row.status ?? "draft",
    templateHtml: row.template_html ?? "",
    audience: row.audience ?? "All contacts",
    recipients: row.recipients ?? 0,
    opens: row.opens ?? 0,
    clicks: row.clicks ?? 0,
    sequence: row.sequence ?? [],
    sendAt: row.send_at,
    createdAt: row.created_at,
  };
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = campaignPatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_campaign", message: firstIssue(parsed.error) }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "empty_patch", message: "Nothing to update." }, { status: 400 });
  }

  if (ctx.demo) {
    const seed = demoCampaigns.find((campaign) => campaign.id === params.id);
    const updated: Campaign = {
      ...(seed ?? {
        id: params.id,
        name: "Untitled campaign",
        subject: "",
        type: "broadcast",
        status: "draft",
        templateHtml: "",
        audience: "All contacts",
        recipients: 0,
        opens: 0,
        clicks: 0,
        sequence: [],
        sendAt: null,
        createdAt: new Date().toISOString(),
      }),
      ...parsed.data,
      sendAt: parsed.data.sendAt === undefined ? seed?.sendAt ?? null : parsed.data.sendAt,
    };
    return NextResponse.json({ campaign: updated, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  // Map camelCase request fields to their snake_case column names.
  const { sendAt, templateHtml, ...rest } = parsed.data;
  const update: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
  if (templateHtml !== undefined) update.template_html = templateHtml;
  if (sendAt !== undefined) update.send_at = sendAt;

  const { data, error } = await db
    .from("campaigns")
    .update(update)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .select(CAMPAIGN_COLUMNS)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "not_found", message: "Campaign not found." }, { status: 404 });
  }

  return NextResponse.json({ campaign: mapCampaign(data) });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can delete campaigns." }, { status: 403 });
  }

  if (ctx.demo) return NextResponse.json({ ok: true, deleted: params.id, demo: true });

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { error } = await db
    .from("campaigns")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deleted: params.id });
}
