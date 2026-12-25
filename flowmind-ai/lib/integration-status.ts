import "server-only";

import type { RowDataPacket } from "mysql2";
import { aiConfigured, aiProviderLabel } from "./ai-providers";
import { ensureSchema } from "./db/migrate";
import { requirePool } from "./db/pool";
import { getEmailAccount } from "./tools";
import type { WorkspaceContext } from "./types";

/**
 * What each connection really is right now. Nothing here can be switched to
 * "connected" by hand: a status is read from the server's settings and from
 * what the workspace has actually set up.
 */

export interface IntegrationStatus {
  id: string;
  name: string;
  category: "AI" | "Email" | "Productivity" | "Messaging" | "Payments";
  description: string;
  state: "working" | "setup" | "unavailable";
  detail: string;
  help: string;
  href?: string;
  action?: string;
}

const set = (name: string) => Boolean(process.env[name]?.trim());

async function workspaceUsage(ctx: WorkspaceContext) {
  const empty = { sheets: 0, slack: 0, telegram: 0, bots: 0 };
  if (ctx.demo) return empty;
  await ensureSchema();
  const pool = requirePool();
  const id = ctx.workspace.id;
  const count = async (sql: string) => Number((await pool.query<RowDataPacket[]>(sql, [id]))[0][0]?.n ?? 0);
  const [sheets, slack, telegram, bots] = await Promise.all([
    count("SELECT COUNT(*) AS n FROM workflows WHERE workspace_id = ? AND definition LIKE '%script.google.com%'"),
    count("SELECT COUNT(*) AS n FROM workflows WHERE workspace_id = ? AND definition LIKE '%hooks.slack.com%'"),
    count("SELECT COUNT(*) AS n FROM chat_channels WHERE workspace_id = ? AND kind = 'telegram'"),
    count("SELECT COUNT(*) AS n FROM chatbots WHERE workspace_id = ? AND status = 'active'"),
  ]);
  return { sheets, slack, telegram, bots };
}

const used = (count: number, what: string) => `Used by ${count} ${what}${count === 1 ? "" : "s"}.`;

export async function integrationStatuses(ctx: WorkspaceContext): Promise<IntegrationStatus[]> {
  const [usage, account] = await Promise.all([workspaceUsage(ctx), ctx.demo ? null : getEmailAccount(ctx)]);
  const mailbox = account && account.status !== "disconnected" ? account : null;
  const serverSmtp = set("SMTP_HOST") && set("SMTP_USER") && set("SMTP_PASSWORD");
  const serverBrevo = set("BREVO_API_KEY") && set("BREVO_SENDER_EMAIL");
  const sender = mailbox
    ? `Sending from ${mailbox.fromEmail}.`
    : serverSmtp || serverBrevo
      ? "Sending from this server's account."
      : "No sender account yet.";
  const stripe = set("STRIPE_SECRET_KEY") && set("STRIPE_WEBHOOK_SECRET");

  return [
    {
      id: "ai",
      name: "AI models",
      category: "AI",
      description: "Powers chatbots, agents, AI workflow steps, lead scoring and writing help in Docs.",
      state: aiConfigured() ? "working" : "setup",
      detail: aiConfigured() ? `Using ${aiProviderLabel()}.` : "No AI key on the server yet.",
      help: "Add a free GROQ_API_KEY (console.groq.com) or GEMINI_API_KEY (aistudio.google.com) to the environment variables and redeploy.",
    },
    {
      id: "email",
      name: "Email (Gmail, SMTP or Brevo)",
      category: "Email",
      description: "Campaigns, workflow emails, booking confirmations and sign-in links.",
      state: mailbox || serverSmtp || serverBrevo ? "working" : "setup",
      detail: sender,
      help: "Save a Gmail app password or a Hostinger mailbox under Tools Hub → Email, or set SMTP_HOST, SMTP_USER and SMTP_PASSWORD on the server.",
      href: "/dashboard/tools?tab=email",
      action: "Email accounts",
    },
    {
      id: "widget",
      name: "Website chat widget",
      category: "Messaging",
      description: "A chatbot on any website, with hand-over to a person in the Inbox.",
      state: usage.bots ? "working" : "setup",
      detail: usage.bots ? `${usage.bots} live chatbot${usage.bots === 1 ? "" : "s"}.` : "No chatbot is live yet.",
      help: "Set a chatbot live and copy its embed code into your site.",
      href: "/dashboard/chatbots",
      action: "Chatbots",
    },
    {
      id: "telegram",
      name: "Telegram",
      category: "Messaging",
      description: "The same chatbot answering on Telegram. Free.",
      state: usage.telegram ? "working" : "setup",
      detail: usage.telegram ? used(usage.telegram, "chatbot") : "No bot connected yet.",
      help: "Create a bot with @BotFather and paste its token on a chatbot's page.",
      href: "/dashboard/chatbots",
      action: "Chatbots",
    },
    {
      id: "sheets",
      name: "Google Sheets",
      category: "Productivity",
      description: "Workflows add rows to your sheet through a free Apps Script web app.",
      state: usage.sheets || set("GOOGLE_SHEETS_WEBHOOK_URL") ? "working" : "setup",
      detail: usage.sheets ? used(usage.sheets, "workflow") : "Not used in a workflow yet.",
      help: "Add an 'Update Google Sheet' step to a workflow. The step shows the script to paste into your sheet.",
      href: "/dashboard/workflows",
      action: "Workflows",
    },
    {
      id: "slack",
      name: "Slack",
      category: "Messaging",
      description: "Workflows post messages to a channel through an incoming webhook.",
      state: usage.slack || set("SLACK_WEBHOOK_URL") ? "working" : "setup",
      detail: usage.slack ? used(usage.slack, "workflow") : "Not used in a workflow yet.",
      help: "Create an incoming webhook in Slack and paste it into a 'Slack message' workflow step.",
      href: "/dashboard/workflows",
      action: "Workflows",
    },
    {
      id: "stripe",
      name: "Stripe",
      category: "Payments",
      description: "Card payments for plan upgrades. Stripe charges a fee per payment.",
      state: stripe ? "working" : "setup",
      detail: stripe ? "Server keys are set." : "Server keys are not set.",
      help: "Set STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and the two STRIPE_PRICE_ values on the server.",
      href: "/dashboard/billing",
      action: "Billing",
    },
    {
      id: "whatsapp",
      name: "WhatsApp",
      category: "Messaging",
      description: "Chatbot replies on WhatsApp.",
      state: "unavailable",
      detail: "Not available yet.",
      help: "Meta requires a verified business account and app review before an app can use WhatsApp.",
    },
  ];
}
