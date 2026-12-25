import "server-only";

import nodemailer from "nodemailer";
import type { EmailAccountConfig } from "./tools";

export interface MailMessage {
  to: string;
  toName?: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: { filename: string; content: string; contentType: string }[];
}

export interface MailResult {
  ok: boolean;
  provider: string;
  messageId?: string;
  error?: string;
}

export function mailerReady(account: EmailAccountConfig | null): boolean {
  if (!account) return false;
  if (account.provider === "brevo") {
    return Boolean(account.brevoApiKey && (account.brevoSenderEmail || account.fromEmail));
  }
  return Boolean(account.smtpHost && account.smtpUser && account.smtpPassword && account.fromEmail);
}

function formatAddress(email: string, name?: string) {
  const cleanName = String(name ?? "").replace(/["\r\n]/g, "").trim();
  return cleanName ? `"${cleanName}" <${email}>` : email;
}

function smtpTransport(account: EmailAccountConfig) {
  const host = account.smtpHost || (account.provider === "gmail" ? "smtp.gmail.com" : "");
  const port = account.smtpPort || (account.provider === "gmail" ? 587 : 587);
  const secure = account.smtpSecure || port === 465;

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: account.smtpUser || account.fromEmail,
      pass: account.smtpPassword,
    },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 25_000,
    tls: { minVersion: "TLSv1.2" },
  });
}

async function sendViaSmtp(account: EmailAccountConfig, message: MailMessage): Promise<MailResult> {
  const transport = smtpTransport(account);
  try {
    const info = await transport.sendMail({
      from: formatAddress(account.fromEmail, account.fromName),
      to: formatAddress(message.to, message.toName),
      replyTo: account.replyTo || account.fromEmail,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments,
    });
    return { ok: true, provider: account.provider, messageId: info.messageId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, provider: account.provider, error: message.slice(0, 1_000) };
  } finally {
    transport.close();
  }
}

async function sendViaBrevo(account: EmailAccountConfig, message: MailMessage): Promise<MailResult> {
  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(20_000),
      headers: {
        "Content-Type": "application/json",
        accept: "application/json",
        "api-key": account.brevoApiKey,
      },
      body: JSON.stringify({
        sender: {
          email: account.brevoSenderEmail || account.fromEmail,
          name: account.fromName || "AI Automation",
        },
        to: [{ email: message.to, name: message.toName || undefined }],
        replyTo: { email: account.replyTo || account.fromEmail },
        subject: message.subject,
        ...(message.html ? { htmlContent: message.html } : { textContent: message.text }),
        ...(message.attachments?.length
          ? {
              attachment: message.attachments.map((file) => ({
                name: file.filename,
                content: Buffer.from(file.content, "utf8").toString("base64"),
              })),
            }
          : {}),
      }),
    });

    const text = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        provider: "brevo",
        error: `Brevo responded with ${response.status}: ${text.slice(0, 500)}`,
      };
    }

    let messageId: string | undefined;
    try {
      const parsed = JSON.parse(text) as { messageId?: string };
      messageId = parsed.messageId;
    } catch {
      messageId = undefined;
    }
    return { ok: true, provider: "brevo", messageId };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, provider: "brevo", error: message.slice(0, 1_000) };
  }
}

export async function sendMail(
  account: EmailAccountConfig,
  message: MailMessage,
): Promise<MailResult> {
  if (account.provider === "brevo") return sendViaBrevo(account, message);
  return sendViaSmtp(account, message);
}
