import { NextResponse } from "next/server";
import { devLinksAllowed } from "@/lib/auth/dev-links";
import { createMagicLink, pruneMagicLinks } from "@/lib/auth/magic";
import { mailConfigured, sendMagicLinkEmail } from "@/lib/auth/mail";
import { isDbConfigured } from "@/lib/db/config";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import { firstIssue, magicLinkSchema } from "@/lib/schemas";

export const dynamic = "force-dynamic";

function safeNext(value: string | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

/**
 * Send a one-time sign-in link.
 *
 * The link only ever goes to the inbox. Local development is the one exception:
 * see `devLinksAllowed()`.
 */
export async function POST(request: Request) {
  if (!isDbConfigured()) {
    return NextResponse.json(
      { error: "demo_mode", message: "No database is configured. Set MYSQL_DATABASE in .env.local to enable magic links." },
      { status: 503 },
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = magicLinkSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_email", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  if (rateLimited(`magic:${email}`, 5, 900) || rateLimited(`magic-ip:${callerIp(request)}`, 20, 900)) {
    return NextResponse.json(
      { error: "rate_limited", message: "Too many sign-in links requested. Try again in a few minutes." },
      { status: 429 },
    );
  }

  if (!mailConfigured() && !devLinksAllowed()) {
    return NextResponse.json(
      { error: "email_not_configured", message: "Sign-in emails are not set up on this server. Use your password." },
      { status: 503 },
    );
  }

  const nextPath = safeNext(parsed.data.next);
  const { token } = await createMagicLink(parsed.data.email, nextPath);
  await pruneMagicLinks();

  const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin;
  const link = `${origin.replace(/\/$/, "")}/auth/confirm?token=${encodeURIComponent(token)}&next=${encodeURIComponent(nextPath)}`;

  if (mailConfigured()) {
    const result = await sendMagicLinkEmail(parsed.data.email, link);
    if (!result.ok) {
      return NextResponse.json(
        { error: "email_failed", message: `Could not send the sign-in email (${result.reason}).` },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, sent: true });
  }

  return NextResponse.json({
    ok: true,
    sent: false,
    devLink: link,
    message: "Email delivery is not configured, so the sign-in link is shown here instead.",
  });
}
