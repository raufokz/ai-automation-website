import "server-only";

import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { demoContacts, demoEmailLists } from "./demo-data";
import { createDbClient } from "./db/client";
import { ensureSchema } from "./db/migrate";
import { requirePool } from "./db/pool";
import { notifyOwners } from "./notify";
import { NO_SENDER_HINT, workspaceSender, type Sender } from "./system-mail";
import { addTracking } from "./tracking";
import type { Campaign, WorkspaceContext } from "./types";

/**
 * Campaign delivery.
 *
 * Demo mode simulates delivery using seeded audience sizes. Connected mode
 * sends from the workspace's own mailbox (or the server's), records an
 * `email_sends` row per recipient and counts opens and clicks. Large audiences go out in batches: the campaign stays "sending"
 * and the cron worker continues it. Sequence follow-ups are sent by the same
 * worker. Without a sender account nothing is sent and the caller receives an
 * honest error.
 */

const BATCH_SIZE = 50;
const DAY_MS = 86_400_000;
/** Campaigns being delivered by this process, to avoid double sends. */
const busy = new Set<string>();

export interface DeliveryResult {
  ok: boolean;
  status: Campaign["status"];
  recipients: number;
  sent: number;
  failed: number;
  message: string;
  scheduled?: boolean;
}

export function demoAudienceCount(audience: string) {
  const named = demoEmailLists.find((list) => list.name.toLowerCase() === audience.toLowerCase());
  if (named) return named.contactCount;
  if (/all contacts/i.test(audience)) return 642;
  return demoContacts.length;
}

export async function audienceCount(ctx: WorkspaceContext, audience: string): Promise<number> {
  if (ctx.demo) return demoAudienceCount(audience);

  const db = createDbClient();
  if (!db) return 0;

  const { data: list } = await db
    .from("contact_lists")
    .select("id")
    .eq("workspace_id", ctx.workspace.id)
    .ilike("name", audience)
    .maybeSingle();

  if (list?.id) {
    const { count } = await db
      .from("contact_list_members")
      .select("*", { count: "exact", head: true })
      .eq("list_id", list.id);
    return count ?? 0;
  }

  const { count } = await db
    .from("contacts")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id);
  return count ?? 0;
}

/** Deliver now, or return scheduled when `sendAt` is in the future. */
export async function deliverCampaign(ctx: WorkspaceContext, campaign: Campaign): Promise<DeliveryResult> {
  if (campaign.sendAt && new Date(campaign.sendAt).getTime() > Date.now()) {
    return {
      ok: true,
      status: "scheduled",
      recipients: campaign.recipients,
      sent: 0,
      failed: 0,
      scheduled: true,
      message: `Scheduled for ${new Date(campaign.sendAt).toLocaleString("en-US")}.`,
    };
  }

  const recipients = campaign.recipients || (await audienceCount(ctx, campaign.audience));

  if (ctx.demo) {
    return {
      ok: true,
      status: "sent",
      recipients,
      sent: recipients,
      failed: 0,
      message: `Demo send simulated for ${recipients.toLocaleString("en-US")} recipients. No email left AI Automation.`,
    };
  }

  await ensureSchema();
  const sender = await workspaceSender(ctx.workspace.id);
  if (!sender) {
    return { ok: false, status: campaign.status, recipients, sent: 0, failed: 0, message: `${NO_SENDER_HINT} Nothing was sent.` };
  }

  const db = createDbClient();
  if (!db) {
    return { ok: false, status: campaign.status, recipients, sent: 0, failed: 0, message: "db is not available." };
  }

  const contacts = await loadAudienceContacts(ctx, campaign.audience);
  if (contacts.length === 0) {
    return {
      ok: false,
      status: campaign.status,
      recipients: 0,
      sent: 0,
      failed: 0,
      message: `No contacts found for “${campaign.audience}”. Add contacts or choose another audience.`,
    };
  }

  if (busy.has(campaign.id)) {
    return { ok: false, status: campaign.status, recipients, sent: 0, failed: 0, message: "This campaign is already being sent." };
  }
  busy.add(campaign.id);
  try {
    const history = await sendHistory(campaign.id);
    const pending = contacts.filter((contact) => !history.has(contact.id));
    const allowance = await emailAllowance(ctx.workspace.id);
    const batch = pending.slice(0, Math.min(BATCH_SIZE, allowance));
    if (pending.length > 0 && batch.length === 0) {
      return {
        ok: false,
        status: campaign.status,
        recipients,
        sent: 0,
        failed: 0,
        message: "The monthly email allowance of this plan is used up. Nothing was sent.",
      };
    }

    let sent = 0;
    let failed = 0;
    for (const contact of batch) {
      const ok = await sendToContact(sender, ctx.workspace.id, campaign, contact, campaign.subject, campaign.templateHtml);
      if (ok) sent += 1;
      else failed += 1;
    }

    const remaining = pending.length - batch.length;
    const delivered = history.size + batch.length;
    const status: Campaign["status"] = remaining > 0 && sent > 0 ? "sending" : sent > 0 || history.size > 0 ? "sent" : "paused";
    await db
      .from("campaigns")
      .update({
        status,
        recipients: delivered,
        // Seeded numbers must not survive the first real send.
        ...(history.size === 0 ? { opens: 0, clicks: 0 } : {}),
        send_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("workspace_id", ctx.workspace.id)
      .eq("id", campaign.id);

    if (sent > 0 && remaining === 0) {
      void notifyOwners(
        ctx.workspace.id,
        "campaign_reports",
        `Campaign sent: ${campaign.subject}`,
        `${delivered} recipient${delivered === 1 ? "" : "s"} in total. Last batch: ${sent} sent, ${failed} failed.`,
      );
    }

    return {
      ok: sent > 0 || (batch.length === 0 && history.size > 0),
      status,
      recipients: delivered,
      sent,
      failed,
      message:
        sent > 0
          ? `Sent ${sent} email${sent === 1 ? "" : "s"}${failed ? ` (${failed} failed)` : ""} from ${sender.from}.${remaining ? ` ${remaining} more are queued for the scheduler.` : ""}`
          : batch.length === 0
            ? "Everyone in this audience has already received it."
            : "Every email was rejected. Check the sender account under Tools Hub → Email.",
    };
  } finally {
    busy.delete(campaign.id);
  }
}

interface Recipient {
  id: string;
  name: string;
  email: string;
  company?: string;
}

/** Emails already attempted per contact: how far each one is in the sequence. */
async function sendHistory(campaignId: string) {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT contact_id, COUNT(*) AS steps, MAX(sent_at) AS last_sent
       FROM email_sends WHERE campaign_id = ? AND contact_id IS NOT NULL GROUP BY contact_id`,
    [campaignId],
  );
  return new Map(
    rows.map((row) => [
      String(row.contact_id),
      { steps: Number(row.steps), lastSent: new Date(`${String(row.last_sent).replace(" ", "T")}Z`).getTime() },
    ]),
  );
}

/** Emails this workspace may still send this month under its plan. */
async function emailAllowance(workspaceId: string) {
  const pool = requirePool();
  const [plans] = await pool.query<RowDataPacket[]>(
    `SELECT p.email_limit FROM subscriptions s JOIN plans p ON p.id = s.plan_id
      WHERE s.workspace_id = ? AND s.status IN ('active', 'trialing')
      ORDER BY s.created_at DESC LIMIT 1`,
    [workspaceId],
  );
  const [fallback] = plans.length
    ? [plans]
    : await pool.query<RowDataPacket[]>("SELECT email_limit FROM plans WHERE slug = 'free' LIMIT 1");
  const limit = fallback[0]?.email_limit;
  if (limit === null) return Number.MAX_SAFE_INTEGER;

  const monthStart = `${new Date().toISOString().slice(0, 7)}-01 00:00:00`;
  const [used] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS used FROM email_sends WHERE workspace_id = ? AND status = 'sent' AND sent_at >= ?",
    [workspaceId, monthStart],
  );
  return Math.max(0, Number(limit ?? 300) - Number(used[0]?.used ?? 0));
}

/** Replace merge tags such as {{first_name}}; unknown tags become empty. */
function merge(text: string, contact: Recipient, asHtml: boolean) {
  const values: Record<string, string> = {
    first_name: contact.name.split(" ")[0] ?? "",
    name: contact.name,
    email: contact.email,
    company: contact.company ?? "",
    app_url: process.env.NEXT_PUBLIC_APP_URL ?? "",
  };
  return text.replace(/\{\{\s*(?:contact\.)?([a-z_]+)\s*\}\}/gi, (_, key: string) => {
    const value = values[key.toLowerCase()] ?? "";
    return asHtml ? value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`) : value;
  });
}

async function sendToContact(
  sender: Sender,
  workspaceId: string,
  campaign: Campaign,
  contact: Recipient,
  subjectTemplate: string,
  bodyTemplate: string,
) {
  const subject = merge(subjectTemplate || campaign.subject, contact, false);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  const sendId = randomUUID();
  const body = merge(bodyTemplate, contact, true) || `<p>${merge(subject, contact, true)}</p>`;
  const footer = appUrl
    ? `<p style="margin-top:32px;font-size:11px;color:#8b8ba3"><a href="${appUrl}/api/public/unsubscribe/${contact.id}">Unsubscribe</a></p>`
    : "";
  const html = (appUrl ? addTracking(body, sendId, appUrl) : body) + footer;
  const text = body.replace(/<br\s*\/?>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "").trim();

  // Recorded first, so an open that arrives at once finds its row.
  const db = createDbClient();
  await db?.from("email_sends").insert({
    id: sendId,
    workspace_id: workspaceId,
    campaign_id: campaign.id,
    contact_id: contact.id,
    email: contact.email,
    status: "queued",
    sent_at: new Date().toISOString(),
  });

  const result = await sender.send({ to: contact.email, toName: contact.name, subject, html, text });
  await db
    ?.from("email_sends")
    .update({ status: result.ok ? "sent" : "failed", error: result.error ?? null })
    .eq("id", sendId);
  return result.ok;
}

/**
 * Send the next due step of a sequence. Step 1 is the campaign email itself;
 * each later step waits its `delayDays` after the one before.
 */
export async function sendFollowUps(ctx: WorkspaceContext, campaign: Campaign) {
  const steps = campaign.sequence;
  if (steps.length < 2 || busy.has(campaign.id)) return 0;
  await ensureSchema();
  const sender = await workspaceSender(ctx.workspace.id);
  if (!sender) return 0;

  busy.add(campaign.id);
  try {
    const history = await sendHistory(campaign.id);
    const limit = Math.min(BATCH_SIZE, await emailAllowance(ctx.workspace.id));
    let sent = 0;
    for (const contact of await loadAudienceContacts(ctx, campaign.audience)) {
      if (sent >= limit) break;
      const progress = history.get(contact.id);
      if (!progress || progress.steps >= steps.length) continue;
      const step = steps[progress.steps];
      const dueAt = progress.lastSent + step.delayDays * DAY_MS;
      // A step overdue by over a week (scheduler was off) is not sent out of the blue.
      if (Date.now() < dueAt || Date.now() > dueAt + 7 * DAY_MS) continue;
      if (await sendToContact(sender, ctx.workspace.id, campaign, contact, step.subject, step.body)) sent += 1;
    }
    return sent;
  } finally {
    busy.delete(campaign.id);
  }
}

async function loadAudienceContacts(ctx: WorkspaceContext, audience: string): Promise<Recipient[]> {
  const workspaceId = ctx.workspace.id;
  const pool = requirePool();
  const [lists] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM contact_lists WHERE workspace_id = ? AND name = ? LIMIT 1",
    [workspaceId, audience],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT c.id, c.name, c.email, c.company FROM contacts c
      ${lists.length ? "JOIN contact_list_members m ON m.contact_id = c.id AND m.list_id = ?" : ""}
      WHERE c.workspace_id = ? AND c.email <> '' AND c.tags NOT LIKE '%"unsubscribed"%'
      ORDER BY c.created_at
      LIMIT 10000`,
    lists.length ? [lists[0].id, workspaceId] : [workspaceId],
  );
  return rows as unknown as Recipient[];
}
