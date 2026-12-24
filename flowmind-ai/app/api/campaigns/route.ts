import { NextResponse } from "next/server";
import { getCampaigns } from "@/lib/data";
import { campaignWriteSchema, firstIssue } from "@/lib/schemas";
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

export async function GET() {
  const ctx = await getWorkspaceContext();
  const campaigns = await getCampaigns(ctx);
  return NextResponse.json({ campaigns, demo: ctx.demo });
}

/** Create a broadcast or sequence campaign in draft state. */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = campaignWriteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_campaign", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const { name, subject, type, templateHtml, audience, sequence } = parsed.data;
  const sendAt = parsed.data.sendAt ?? null;
  const status = sendAt ? "scheduled" : parsed.data.status ?? "draft";

  if (ctx.demo) {
    const campaign: Campaign = {
      id: `cmp_demo_${crypto.randomUUID()}`,
      name,
      subject,
      type,
      status,
      templateHtml:
        templateHtml ||
        `<h1>${subject}</h1><p>Hi there,</p><p>This is a demo campaign from ${ctx.workspace.name}. Edit the HTML before sending.</p>`,
      audience,
      recipients: 0,
      opens: 0,
      clicks: 0,
      sequence,
      sendAt,
      createdAt: new Date().toISOString(),
    };
    return NextResponse.json({ campaign, demo: true }, { status: 201 });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("campaigns")
    .insert({
      workspace_id: ctx.workspace.id,
      name,
      subject,
      type,
      status,
      template_html:
        templateHtml ||
        `<h1>${subject}</h1><p>Hi there,</p><p>This is a campaign from ${ctx.workspace.name}. Edit the HTML before sending.</p>`,
      audience,
      sequence,
      send_at: sendAt,
      created_by: ctx.user.id,
    })
    .select(CAMPAIGN_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: "create_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ campaign: mapCampaign(data) }, { status: 201 });
}
