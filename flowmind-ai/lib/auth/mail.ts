import "server-only";

/**
 * Transactional email (Brevo).
 *
 * Magic links and invitations are emailed when BREVO_API_KEY +
 * BREVO_SENDER_EMAIL are configured. When they are not, the auth routes return
 * the sign-in link in the JSON response so local development still works.
 */

export function mailConfigured() {
  return Boolean(process.env.BREVO_API_KEY && process.env.BREVO_SENDER_EMAIL);
}

async function sendEmail({ to, subject, html }: { to: string; subject: string; html: string }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !senderEmail) return { ok: false as const, reason: "not_configured" };

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": apiKey },
      body: JSON.stringify({
        sender: { email: senderEmail, name: "AI Automation" },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
    });
    if (!response.ok) {
      return { ok: false as const, reason: `Brevo returned ${response.status}` };
    }
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, reason: error instanceof Error ? error.message : "Network error" };
  }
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
