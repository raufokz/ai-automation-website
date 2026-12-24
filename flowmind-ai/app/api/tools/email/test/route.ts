import { NextResponse } from "next/server";
import { sendMail, mailerReady } from "@/lib/mailer";
import { emailTestSchema, firstIssue } from "@/lib/schemas";
import { getEmailAccount, markEmailAccountTest } from "@/lib/tools";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Send a test email through the saved sender, then record the result. */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  const body = await request.json().catch(() => ({}));
  const parsed = emailTestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_test", message: firstIssue(parsed.error) },
      { status: 400 },
    );
  }

  const account = await getEmailAccount(ctx);
  if (!mailerReady(account) || !account) {
    return NextResponse.json(
      {
        error: "not_configured",
        message: "Save your Gmail SMTP or Brevo credentials before sending a test.",
      },
      { status: 400 },
    );
  }

  const to = parsed.data.to || ctx.user.email;
  const result = await sendMail(account, {
    to,
    toName: ctx.user.name,
    subject: "AI Automation — sender test",
    text: `Hi ${ctx.user.name || "there"},

This is a test email from your AI Automation Tools Hub.

Sender: ${account.fromName} <${account.fromEmail}>
Reply-to: ${account.replyTo || account.fromEmail}
Provider: ${account.provider}

If you received this, your outreach sender is ready.

— AI Automation`,
  });

  await markEmailAccountTest(ctx, result.ok, result.error ?? null);

  if (!result.ok) {
    return NextResponse.json(
      { error: "test_failed", message: result.error ?? "The test email failed." },
      { status: 502 },
    );
  }

  return NextResponse.json({ ok: true, to, messageId: result.messageId ?? null, provider: result.provider });
}
