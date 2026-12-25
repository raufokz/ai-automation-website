import "server-only";

import { sendMail, type MailMessage, type MailResult } from "./mailer";
import { getEmailAccount, type EmailAccountConfig } from "./tools";
import type { WorkspaceContext } from "./types";

/**
 * Which account sends an email.
 *
 * A workspace that saved its own Gmail, SMTP or Brevo account (Tools Hub →
 * Email) sends from it. Otherwise the server-wide account from the environment
 * is used: any SMTP mailbox (Hostinger mailboxes are free with hosting) or Brevo.
 */

const env = (name: string) => process.env[name]?.trim() ?? "";

function systemAccount(): EmailAccountConfig | null {
  const base: EmailAccountConfig = {
    id: "system",
    provider: "smtp",
    fromName: env("MAIL_FROM_NAME") || "AI Automation",
    fromEmail: "",
    replyTo: "",
    smtpHost: "",
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: "",
    smtpPassword: "",
    brevoApiKey: "",
    brevoSenderEmail: "",
    status: "connected",
    lastError: null,
    lastTestedAt: null,
  };

  if (env("SMTP_HOST") && env("SMTP_USER") && env("SMTP_PASSWORD")) {
    const port = Number(env("SMTP_PORT")) || 465;
    return {
      ...base,
      fromEmail: env("SMTP_FROM") || env("SMTP_USER"),
      smtpHost: env("SMTP_HOST"),
      smtpPort: port,
      smtpSecure: port === 465,
      smtpUser: env("SMTP_USER"),
      smtpPassword: env("SMTP_PASSWORD"),
    };
  }
  if (env("BREVO_API_KEY") && env("BREVO_SENDER_EMAIL")) {
    return {
      ...base,
      provider: "brevo",
      fromEmail: env("BREVO_SENDER_EMAIL"),
      brevoApiKey: env("BREVO_API_KEY"),
      brevoSenderEmail: env("BREVO_SENDER_EMAIL"),
    };
  }
  return null;
}

export function systemMailConfigured() {
  return systemAccount() !== null;
}

export async function sendSystemMail(message: MailMessage): Promise<MailResult> {
  const account = systemAccount();
  if (!account) return { ok: false, provider: "none", error: "not_configured" };
  return sendMail(account, message);
}

export interface Sender {
  from: string;
  send: (message: MailMessage) => Promise<MailResult>;
}

export const NO_SENDER_HINT =
  "No email sender is set up. Save a Gmail or SMTP account under Tools Hub → Email, or add SMTP_HOST, SMTP_USER and SMTP_PASSWORD to the environment.";

/** The sender for one workspace, or null when nothing is configured. */
export async function workspaceSender(workspaceId: string): Promise<Sender | null> {
  const own = await getEmailAccount({ demo: false, workspace: { id: workspaceId } } as WorkspaceContext);
  const account = own && own.status !== "disconnected" ? own : systemAccount();
  if (!account) return null;
  return { from: account.fromEmail, send: (message) => sendMail(account, message) };
}
