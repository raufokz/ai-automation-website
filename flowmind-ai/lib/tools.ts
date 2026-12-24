import "server-only";

import { decryptSecret, encryptSecret } from "./crypto";
import { createDbClient } from "./db/client";
import { demoCampaigns } from "./demo-data";
import type { WorkspaceContext } from "./types";

export type EmailProvider = "gmail" | "brevo" | "smtp";

export interface EmailAccountConfig {
  id: string;
  provider: EmailProvider;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  brevoApiKey: string;
  brevoSenderEmail: string;
  status: "connected" | "error" | "disconnected";
  lastError: string | null;
  lastTestedAt: string | null;
}

export interface EmailAccountSummary {
  provider: EmailProvider;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  brevoSenderEmail: string;
  hasSmtpPassword: boolean;
  hasBrevoApiKey: boolean;
  status: "connected" | "error" | "disconnected";
  lastError: string | null;
  lastTestedAt: string | null;
}

export interface EmailAccountInput {
  provider: EmailProvider;
  fromName: string;
  fromEmail: string;
  replyTo?: string;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPassword?: string;
  brevoApiKey?: string;
  brevoSenderEmail?: string;
}

export interface ToolRunSummary {
  id: string;
  tool: string;
  status: string;
  title: string;
  creditsUsed: number;
  createdAt: string;
  result: Record<string, unknown>;
}

export interface OutreachSendSummary {
  id: string;
  recipient: string;
  recipientName: string;
  subject: string;
  status: "sent" | "failed";
  error: string | null;
  sentAt: string;
}

function mapAccountRow(row: any): EmailAccountConfig {
  return {
    id: row.id,
    provider: row.provider ?? "gmail",
    fromName: row.from_name ?? "",
    fromEmail: row.from_email ?? "",
    replyTo: row.reply_to ?? "",
    smtpHost: row.smtp_host ?? "",
    smtpPort: Number(row.smtp_port ?? 587),
    smtpSecure: Boolean(row.smtp_secure),
    smtpUser: row.smtp_user ?? "",
    smtpPassword: decryptSecret(row.smtp_password),
    brevoApiKey: decryptSecret(row.brevo_api_key),
    brevoSenderEmail: row.brevo_sender_email ?? "",
    status: row.status ?? "disconnected",
    lastError: row.last_error ?? null,
    lastTestedAt: row.last_tested_at ?? null,
  };
}

export function summariseEmailAccount(account: EmailAccountConfig): EmailAccountSummary {
  return {
    provider: account.provider,
    fromName: account.fromName,
    fromEmail: account.fromEmail,
    replyTo: account.replyTo,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpSecure: account.smtpSecure,
    smtpUser: account.smtpUser,
    brevoSenderEmail: account.brevoSenderEmail,
    hasSmtpPassword: Boolean(account.smtpPassword),
    hasBrevoApiKey: Boolean(account.brevoApiKey),
    status: account.status,
    lastError: account.lastError,
    lastTestedAt: account.lastTestedAt,
  };
}

async function rawAccountRow(ctx: WorkspaceContext) {
  if (ctx.demo) return null;
  const db = createDbClient();
  if (!db) return null;
  const { data } = await db
    .from("email_accounts")
    .select("*")
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  return data ?? null;
}

export async function getEmailAccount(ctx: WorkspaceContext): Promise<EmailAccountConfig | null> {
  const row = await rawAccountRow(ctx);
  return row ? mapAccountRow(row) : null;
}

export async function saveEmailAccount(
  ctx: WorkspaceContext,
  input: EmailAccountInput,
): Promise<{ account: EmailAccountSummary | null; error: string | null }> {
  if (ctx.demo) return { account: null, error: "Connect a database to save sender accounts." };

  const db = createDbClient();
  if (!db) return { account: null, error: "Database is not configured." };

  const existing = await rawAccountRow(ctx);

  const smtpPassword = input.smtpPassword
    ? encryptSecret(input.smtpPassword)
    : existing?.smtp_password ?? null;
  const brevoApiKey = input.brevoApiKey
    ? encryptSecret(input.brevoApiKey)
    : existing?.brevo_api_key ?? null;

  const provider = input.provider;
  const hasSecret = provider === "brevo" ? Boolean(brevoApiKey) : Boolean(smtpPassword);
  const status = hasSecret ? "connected" : "disconnected";

  const payload = {
    workspace_id: ctx.workspace.id,
    provider,
    from_name: input.fromName,
    from_email: input.fromEmail,
    reply_to: input.replyTo || input.fromEmail,
    smtp_host: input.smtpHost ?? "",
    smtp_port: input.smtpPort ?? 587,
    smtp_secure: input.smtpSecure ?? false,
    smtp_user: input.smtpUser ?? "",
    smtp_password: smtpPassword,
    brevo_api_key: brevoApiKey,
    brevo_sender_email: input.brevoSenderEmail || input.fromEmail,
    status,
    last_error: null,
  };

  let row: any = null;

  if (existing) {
    const { data, error } = await db
      .from("email_accounts")
      .update(payload)
      .eq("id", existing.id)
      .select("*")
      .single();
    if (error) return { account: null, error: error.message };
    row = data;
  } else {
    const { data, error } = await db
      .from("email_accounts")
      .insert(payload)
      .select("*")
      .single();
    if (error) return { account: null, error: error.message };
    row = data;
  }

  return { account: summariseEmailAccount(mapAccountRow(row)), error: null };
}

export async function markEmailAccountTest(
  ctx: WorkspaceContext,
  ok: boolean,
  error: string | null,
): Promise<void> {
  if (ctx.demo) return;
  const db = createDbClient();
  if (!db) return;
  await db
    .from("email_accounts")
    .update({
      status: ok ? "connected" : "error",
      last_error: ok ? null : (error ?? "Test failed.").slice(0, 1_000),
      last_tested_at: new Date().toISOString(),
    })
    .eq("workspace_id", ctx.workspace.id);
}

export async function logToolRun(
  ctx: WorkspaceContext,
  input: {
    tool: "seo_audit" | "email_send" | "ai_media" | "integration";
    status: "success" | "failed" | "running";
    title: string;
    input: Record<string, unknown>;
    result: Record<string, unknown>;
    creditsUsed?: number;
  },
): Promise<void> {
  if (ctx.demo) return;
  const db = createDbClient();
  if (!db) return;
  await db.from("tool_runs").insert({
    workspace_id: ctx.workspace.id,
    tool: input.tool,
    status: input.status,
    title: input.title.slice(0, 255),
    input: input.input,
    result: input.result,
    credits_used: input.creditsUsed ?? 0,
    created_by: ctx.user.id,
  });
}

export async function getToolRuns(ctx: WorkspaceContext, limit = 8): Promise<ToolRunSummary[]> {
  if (ctx.demo) return [];
  const db = createDbClient();
  if (!db) return [];
  const { data } = await db
    .from("tool_runs")
    .select("id, tool, status, title, credits_used, result, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false })
    .limit(limit);

  return (data ?? []).map((row: any) => ({
    id: row.id,
    tool: row.tool,
    status: row.status,
    title: row.title ?? "",
    creditsUsed: Number(row.credits_used ?? 0),
    createdAt: row.created_at ?? new Date().toISOString(),
    result: row.result ?? {},
  }));
}

export async function recordOutreachSend(
  ctx: WorkspaceContext,
  input: {
    provider: string;
    recipient: string;
    recipientName: string;
    subject: string;
    body: string;
    status: "sent" | "failed";
    providerMessageId?: string | null;
    error?: string | null;
  },
): Promise<void> {
  if (ctx.demo) return;
  const db = createDbClient();
  if (!db) return;
  await db.from("email_outreach_sends").insert({
    workspace_id: ctx.workspace.id,
    provider: input.provider,
    recipient: input.recipient,
    recipient_name: input.recipientName,
    subject: input.subject.slice(0, 512),
    body: input.body,
    status: input.status,
    provider_message_id: input.providerMessageId ?? null,
    error: input.error ?? null,
    sent_at: new Date().toISOString(),
    created_by: ctx.user.id,
  });
}

export async function getOutreachHistory(
  ctx: WorkspaceContext,
  limit = 10,
): Promise<OutreachSendSummary[]> {
  if (ctx.demo) return [];
  const db = createDbClient();
  if (!db) return [];
  const { data } = await db
    .from("email_outreach_sends")
    .select("id, recipient, recipient_name, subject, status, error, sent_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("sent_at", { ascending: false })
    .limit(limit);

  return (data ?? []).map((row: any) => ({
    id: row.id,
    recipient: row.recipient,
    recipientName: row.recipient_name ?? "",
    subject: row.subject ?? "",
    status: row.status ?? "failed",
    error: row.error ?? null,
    sentAt: row.sent_at ?? new Date().toISOString(),
  }));
}

/** Emails delivered this month across campaigns and Tools Hub outreach. */
export async function getMonthlyEmailUsage(ctx: WorkspaceContext): Promise<number> {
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

  const [campaigns, outreach] = await Promise.all([
    db
      .from("email_sends")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", ctx.workspace.id)
      .eq("status", "sent")
      .gte("sent_at", monthStart.toISOString()),
    db
      .from("email_outreach_sends")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", ctx.workspace.id)
      .eq("status", "sent")
      .gte("sent_at", monthStart.toISOString()),
  ]);

  return (campaigns.count ?? 0) + (outreach.count ?? 0);
}
