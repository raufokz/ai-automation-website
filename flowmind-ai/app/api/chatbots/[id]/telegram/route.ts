import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { rateLimited } from "@/lib/rate-limit";
import { requestOrigin } from "@/lib/request-origin";
import { connectTelegram, disconnectTelegram, telegramChannel } from "@/lib/telegram";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

/** The signed-in workspace, but only for one of its own chatbots. */
async function ownBot(id: string) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return { ctx: null, response };
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT id FROM chatbots WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  if (!rows.length) return { ctx: null, response: fail("Chatbot not found.", 404, "not_found") };
  return { ctx, response: null };
}

export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await ownBot(id);
  if (!ctx) return response;
  const channel = await telegramChannel(id);
  return NextResponse.json({ connected: Boolean(channel), username: channel?.username ?? "" });
}

export async function POST(request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await ownBot(id);
  if (!ctx) return response;
  if (ctx.role === "member") return fail("Only owners and admins can connect channels.", 403, "forbidden");
  if (rateLimited(`tg-connect:${ctx.workspace.id}`, 10, 600)) return fail("Please wait a few minutes.", 429, "rate_limited");
  const parsed = z
    .object({ token: z.string().trim().regex(/^\d{5,}:[A-Za-z0-9_-]{30,}$/, "That does not look like a bot token from @BotFather.") })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Paste the bot token.");

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || requestOrigin(request)).replace(/\/+$/, "");
  try {
    const username = await connectTelegram(ctx.workspace.id, id, parsed.data.token, appUrl);
    return NextResponse.json({ connected: true, username });
  } catch (error) {
    return fail(`Telegram: ${error instanceof Error ? error.message : "could not connect."}`, 502, "telegram_failed");
  }
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await ownBot(id);
  if (!ctx) return response;
  if (ctx.role === "member") return fail("Only owners and admins can disconnect channels.", 403, "forbidden");
  await disconnectTelegram(id);
  return NextResponse.json({ connected: false, username: "" });
}
