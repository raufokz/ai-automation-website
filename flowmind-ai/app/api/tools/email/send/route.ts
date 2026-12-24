import { NextResponse } from "next/server";
import { mailerReady, sendMail } from "@/lib/mailer";
import { planFor } from "@/lib/plans";
import { emailSendSchema, firstIssue } from "@/lib/schemas";
import { renderSubject, renderTemplate } from "@/lib/templating";
import {
  getEmailAccount,
  getMonthlyEmailUsage,
  logToolRun,
  recordOutreachSend,
} from "@/lib/tools";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Small pause between messages keeps provider rate limits and spam filters happy. */
const SEND_GAP_MS = 250;

export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "Request body must be JSON." },
      { status: 400 },
    );
  }

  const parsed = emailSendSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_send", message: firstIssue(parsed.error) },
      { status: 400 },
    );
  }

  const { subject, body, recipients, preview } = parsed.data;

  if (preview) {
    const first = recipients[0];
    return NextResponse.json({
      preview: {
        to: first.email,
        subject: renderSubject(subject, first),
        body: renderTemplate(body, first),
      },
    });
  }

  if (ctx.demo) {
    return NextResponse.json(
      {
        error: "demo_mode",
        message: "Connect a database and save a sender account before sending real email.",
      },
      { status: 400 },
    );
  }

  const account = await getEmailAccount(ctx);
  if (!mailerReady(account) || !account) {
    return NextResponse.json(
      {
        error: "not_configured",
        message: "Add a Gmail SMTP or Brevo sender in the Email tab before sending.",
      },
      { status: 400 },
    );
  }

  const plan = planFor(ctx.workspace.planId);
  const used = await getMonthlyEmailUsage(ctx);
  if (plan.emails !== null && used + recipients.length > plan.emails) {
    return NextResponse.json(
      {
        error: "email_limit",
        message: `This send needs ${recipients.length} emails but your ${plan.name} plan has only ${Math.max(0, plan.emails - used)} left this month. Nothing was sent.`,
        used,
        limit: plan.emails,
        required: recipients.length,
      },
      { status: 403 },
    );
  }

  const results: {
    email: string;
    name: string;
    subject: string;
    status: "sent" | "failed";
    messageId?: string | null;
    error?: string;
  }[] = [];

  for (let index = 0; index < recipients.length; index += 1) {
    const recipient = recipients[index];
    const renderedSubject = renderSubject(subject, recipient);
    const renderedBody = renderTemplate(body, recipient);

    const result = await sendMail(account, {
      to: recipient.email,
      toName: recipient.name || undefined,
      subject: renderedSubject,
      text: renderedBody,
    });

    await recordOutreachSend(ctx, {
      provider: account.provider,
      recipient: recipient.email,
      recipientName: recipient.name ?? "",
      subject: renderedSubject,
      body: renderedBody,
      status: result.ok ? "sent" : "failed",
      providerMessageId: result.messageId ?? null,
      error: result.error ?? null,
    });

    results.push({
      email: recipient.email,
      name: recipient.name ?? "",
      subject: renderedSubject,
      status: result.ok ? "sent" : "failed",
      messageId: result.messageId ?? null,
      error: result.error,
    });

    if (index < recipients.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, SEND_GAP_MS));
    }
  }

  const sent = results.filter((entry) => entry.status === "sent").length;
  const failed = results.length - sent;

  await logToolRun(ctx, {
    tool: "email_send",
    status: failed > 0 && sent === 0 ? "failed" : "success",
    title: `Outreach — ${sent}/${results.length} delivered`,
    input: { recipients: recipients.map((recipient) => recipient.email), subject },
    result: { sent, failed, provider: account.provider },
    creditsUsed: 0,
  });

  return NextResponse.json({
    sent,
    failed,
    results,
    provider: account.provider,
    usage: {
      used: used + sent,
      limit: plan.emails,
      remaining: plan.emails === null ? null : Math.max(0, plan.emails - used - sent),
    },
  });
}
