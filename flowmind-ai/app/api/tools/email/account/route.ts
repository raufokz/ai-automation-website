import { NextResponse } from "next/server";
import { toolsEncryptionReady } from "@/lib/crypto";
import { firstIssue, emailAccountSchema } from "@/lib/schemas";
import {
  getEmailAccount,
  saveEmailAccount,
  summariseEmailAccount,
} from "@/lib/tools";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const WRITE_ROLES = ["owner", "admin"];

export async function GET() {
  const ctx = await getWorkspaceContext();
  const account = await getEmailAccount(ctx);
  return NextResponse.json({
    account: account ? summariseEmailAccount(account) : null,
    demo: ctx.demo,
    encryptionReady: toolsEncryptionReady(),
  });
}

export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  if (ctx.demo) {
    return NextResponse.json(
      { error: "demo_mode", message: "Connect a database before saving a sender account." },
      { status: 400 },
    );
  }
  if (!WRITE_ROLES.includes(ctx.role)) {
    return NextResponse.json(
      { error: "forbidden", message: "Only workspace owners and admins can change the sender." },
      { status: 403 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "Request body must be JSON." },
      { status: 400 },
    );
  }

  const parsed = emailAccountSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_account", message: firstIssue(parsed.error) },
      { status: 400 },
    );
  }

  const existing = await getEmailAccount(ctx);
  const data = parsed.data;

  if (data.provider === "brevo") {
    if (!data.brevoApiKey && !existing?.brevoApiKey) {
      return NextResponse.json(
        { error: "missing_secret", message: "Enter your Brevo API key." },
        { status: 400 },
      );
    }
  } else if (!data.smtpPassword && !existing?.smtpPassword) {
    return NextResponse.json(
      { error: "missing_secret", message: "Enter your SMTP app password." },
      { status: 400 },
    );
  }

  const result = await saveEmailAccount(ctx, data);
  if (result.error) {
    return NextResponse.json(
      { error: "save_failed", message: result.error },
      { status: 500 },
    );
  }

  return NextResponse.json({ account: result.account, encryptionReady: toolsEncryptionReady() });
}
