import "server-only";

import { sendSystemMail, systemMailConfigured } from "../system-mail";

/**
 * Transactional email (any SMTP mailbox, or Brevo — see lib/system-mail.ts).
 *
 * Magic links and invitations are emailed when a sender is configured. When it
 * is not, the auth routes return the sign-in link in the JSON response so local
 * development still works.
 */

export function mailConfigured() {
  return systemMailConfigured();
}

async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }) {
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const result = await sendSystemMail({ to, subject, html, text });
  return result.ok ? { ok: true as const } : { ok: false as const, reason: result.error ?? "send_failed" };
}

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function shell(title: string, body: string) {
  return `
  <div style="font-family:Inter,Arial,sans-serif;background:#0b0b12;padding:32px">
    <div style="max-width:520px;margin:0 auto;background:#14141f;border:1px solid #262636;border-radius:16px;padding:28px;color:#e6e6f0">
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#a5b4fc">AI Automation</p>
      <h1 style="margin:0 0 14px;font-size:20px">${title}</h1>
      ${body}
      <p style="margin:24px 0 0;font-size:11px;color:#8b8ba3">If you did not request this email you can safely ignore it.</p>
    </div>
  </div>`;
}

export async function sendMagicLinkEmail(email: string, url: string) {
  const html = shell(
    "Your sign-in link",
    `<p style="margin:0 0 16px;font-size:14px;color:#b9b9cc">Click the button below to sign in. The link expires in 15 minutes and can only be used once.</p>
     <a href="${url}" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-size:14px;font-weight:600">Sign in to AI Automation</a>
     <p style="margin:18px 0 0;font-size:11px;color:#8b8ba3;word-break:break-all">${url}</p>`,
  );
  return sendEmail({ to: email, subject: "Sign in to AI Automation", html });
}

export async function sendInviteEmail(email: string, workspaceName: string, url: string) {
  // The workspace name is user input and must not become markup in someone's inbox.
  const safeName = escapeHtml(workspaceName);
  const html = shell(
    `Join ${safeName}`,
    `<p style="margin:0 0 16px;font-size:14px;color:#b9b9cc">You have been invited to the <strong>${safeName}</strong> workspace on AI Automation. Create your account to accept.</p>
     <a href="${url}" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;padding:11px 20px;border-radius:10px;font-size:14px;font-weight:600">Accept invitation</a>
     <p style="margin:18px 0 0;font-size:11px;color:#8b8ba3;word-break:break-all">${url}</p>`,
  );
  return sendEmail({ to: email, subject: `You're invited to ${workspaceName} on AI Automation`, html });
}

/** Tell the site owner that someone used the public contact form. */
export async function sendContactNotification(to: string, from: { name: string; email: string; message: string }) {
  const html = shell(
    "New website message",
    `<p style="margin:0 0 12px;font-size:14px;color:#b9b9cc"><strong>${escapeHtml(from.name)}</strong> (${escapeHtml(from.email)})</p>
     <p style="margin:0;font-size:14px;white-space:pre-wrap">${escapeHtml(from.message)}</p>`,
  );
  return sendEmail({ to, subject: "New message from your website", html });
}

/** A webhook or scheduled run failed while nobody was watching. */
export async function sendWorkflowFailureEmail(to: string, workflowName: string, error: string) {
  const html = shell(
    "A workflow run failed",
    `<p style="margin:0 0 12px;font-size:14px;color:#b9b9cc"><strong>${escapeHtml(workflowName)}</strong> stopped with this error:</p>
     <p style="margin:0;font-size:13px">${escapeHtml(error)}</p>`,
  );
  return sendEmail({ to, subject: "A workflow run failed", html });
}
