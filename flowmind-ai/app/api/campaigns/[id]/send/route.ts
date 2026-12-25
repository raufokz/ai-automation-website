import { NextResponse } from "next/server";
import { audienceCount, deliverCampaign, demoAudienceCount } from "@/lib/campaign-sender";
import { demoCampaigns } from "@/lib/demo-data";
import { planFor } from "@/lib/plans";
import { campaignSendSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Campaign } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Send or schedule a campaign.
 *
 * The monthly plan email allowance is checked before delivery. Demo sends are
 * simulated and labelled as such; connected sends require Brevo credentials.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  const body = await request.json().catch(() => ({}));
  const parsed = campaignSendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_send", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const campaign = await resolveCampaign(ctx, params.id, parsed.data.campaign);
  if (!campaign) {
    return NextResponse.json({ error: "not_found", message: "Campaign not found." }, { status: 404 });
  }
  if (campaign.status === "sent") {
    return NextResponse.json({ error: "already_sent", message: "This campaign has already been sent." }, { status: 409 });
  }

  const recipients =
    campaign.recipients || (ctx.demo ? demoAudienceCount(campaign.audience) : await audienceCount(ctx, campaign.audience));
  if (recipients <= 0) {
    return NextResponse.json(
      { error: "empty_audience", message: "This audience has no contacts yet. Add contacts before sending." },
      { status: 400 },
    );
  }

  const plan = planFor(ctx.workspace.planId);
  if (plan.emails !== null) {
    const used = await monthlyEmailUsage(ctx);
    if (used + recipients > plan.emails) {
      return NextResponse.json(
        {
          error: "email_limit",
          message: `This send needs ${recipients.toLocaleString("en-US")} emails but your ${plan.name} plan has only ${Math.max(0, plan.emails - used).toLocaleString("en-US")} left this month. Nothing was sent.`,
          used,
          limit: plan.emails,
          required: recipients,
        },
        { status: 403 },
      );
    }
  }

  const sendAt = parsed.data.sendAt ?? campaign.sendAt ?? null;
  const prepared: Campaign = { ...campaign, recipients, sendAt };
  const result = await deliverCampaign(ctx, prepared);

  const updated: Partial<Campaign> = {
    id: campaign.id,
    status: result.status,
    recipients: result.recipients,
    sendAt: result.scheduled ? sendAt : new Date().toISOString(),
  };

  if (!ctx.demo && result.status !== "scheduled") {
    // The sender already updated the row; this keeps the response shape stable.
    updated.recipients = result.recipients;
  }

  return NextResponse.json({
    campaign: updated,
    result,
    demo: ctx.demo,
  });
}

async function resolveCampaign(
  ctx: Awaited<ReturnType<typeof getWorkspaceContext>>,
  id: string,
  snapshot?: { id?: string; name?: string; audience?: string; recipients?: number },
): Promise<Campaign | null> {
  if (ctx.demo) {
    const seed = demoCampaigns.find((campaign) => campaign.id === id);
    if (seed) return seed;
    if (snapshot) {
      return {
        id,
        name: snapshot.name ?? "Demo campaign",
        subject: snapshot.name ?? "Demo campaign",
        type: "broadcast",
        status: "draft",
        templateHtml: "",
        audience: snapshot.audience ?? "All contacts",
        recipients: snapshot.recipients ?? 0,
        opens: 0,
        clicks: 0,
        sequence: [],
        sendAt: null,
        createdAt: new Date().toISOString(),
      };
    }
    return null;
  }

  const db = createDbClient();
  if (!db) return null;
  const { data } = await db
    .from("campaigns")
    .select("id, name, subject, type, status, template_html, audience, recipients, opens, clicks, sequence, send_at, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;

  return {
    id: data.id,
    name: data.name,
    subject: data.subject ?? "",
    type: data.type ?? "broadcast",
    status: data.status ?? "draft",
    templateHtml: data.template_html ?? "",
    audience: data.audience ?? "All contacts",
    recipients: data.recipients ?? 0,
    opens: data.opens ?? 0,
    clicks: data.clicks ?? 0,
    sequence: data.sequence ?? [],
    sendAt: data.send_at,
    createdAt: data.created_at,
  };
}

async function monthlyEmailUsage(ctx: Awaited<ReturnType<typeof getWorkspaceContext>>) {
  if (ctx.demo) {
    return demoCampaigns
      .filter((campaign) => campaign.status === "sent")
      .reduce((sum, campaign) => sum + campaign.recipients, 0);
  }

  const db = createDbClient();
  if (!db) return 0;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { count } = await db
    .from("email_sends")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .eq("status", "sent")
    .gte("sent_at", monthStart.toISOString());
  return count ?? 0;
}
