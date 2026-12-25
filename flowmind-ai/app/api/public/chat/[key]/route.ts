import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { aiConfigured } from "@/lib/ai";
import { answerChatbot, persistConversation } from "@/lib/chatbot";
import { isDbConfigured } from "@/lib/db/config";
import { consumeCreditsTx } from "@/lib/db/credits";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { CREDIT_COSTS } from "@/lib/plans";
import { addVisitorMessage, askForHuman, visitorThread } from "@/lib/inbox";
import { callerIp, rateLimited } from "@/lib/rate-limit";

/**
 * Public endpoint behind the embeddable website widget (`/embed.js`).
 *
 * No session and no cookies: the embed key names one live chatbot, the reply is
 * charged to that bot's workspace, and requests are rate limited so a copied
 * key cannot quietly drain the owner's credits.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

const messageSchema = z.object({
  message: z.string().trim().min(1).max(2_000),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4_000) }))
    .max(20)
    .optional()
    .default([]),
  conversationId: z.string().max(80).optional().nullable(),
});

interface BotRow extends RowDataPacket {
  id: string;
  workspace_id: string;
  name: string;
  system_prompt: string;
  personality: string;
  model: string;
  temperature: string | number;
  channels: unknown;
}

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: CORS });
}

async function findLiveBot(key: string): Promise<BotRow | null> {
  if (!isDbConfigured() || key.length > 128) return null;
  const [rows] = await requirePool().query<BotRow[]>(
    `SELECT id, workspace_id, name, system_prompt, personality, model, temperature, channels
       FROM chatbots
      WHERE embed_key = ? AND status = 'active'
      LIMIT 1`,
    [key],
  );
  const bot = rows[0];
  if (!bot) return null;
  // MariaDB returns JSON columns as text.
  const channels = typeof bot.channels === "string" ? JSON.parse(bot.channels || "{}") : bot.channels;
  return (channels as { website?: boolean } | null)?.website === false ? null : bot;
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(request: Request, props: { params: Promise<{ key: string }> }) {
  const params = await props.params;
  const bot = await findLiveBot(params.key);
  if (!bot) return reply({ error: "not_found", message: "This assistant is not available." }, 404);

  // The widget polls with its conversation id to pick up replies from a person.
  const conversationId = new URL(request.url).searchParams.get("conversationId");
  if (conversationId) {
    await ensureSchema();
    const thread = await visitorThread(bot.workspace_id, bot.id, conversationId);
    return reply(thread ?? { handoff: false, messages: [] });
  }
  return reply({ name: bot.name });
}

const humanSchema = z.object({
  action: z.literal("human"),
  conversationId: z.string().max(80).optional().nullable(),
  email: z.string().trim().toLowerCase().email().max(255).optional().or(z.literal("")),
});

export async function POST(request: Request, props: { params: Promise<{ key: string }> }) {
  const params = await props.params;
  if (
    rateLimited(`widget:${params.key}:${callerIp(request)}`, 15, 60) ||
    rateLimited(`widget:${params.key}`, 300, 3600)
  ) {
    return reply({ error: "rate_limited", message: "Too many messages. Please wait a moment." }, 429);
  }

  const bot = await findLiveBot(params.key);
  if (!bot) return reply({ error: "not_found", message: "This assistant is not available." }, 404);

  const body = await request.json().catch(() => null);
  await ensureSchema();

  const human = humanSchema.safeParse(body);
  if (human.success) {
    // Each new request emails the owner, so these are limited far more tightly.
    if (rateLimited(`handoff:${params.key}:${callerIp(request)}`, 3, 600) || rateLimited(`handoff:${params.key}`, 20, 3600)) {
      return reply({ error: "rate_limited", message: "Please wait a few minutes before asking again." }, 429);
    }
    const conversationId = await askForHuman({
      workspaceId: bot.workspace_id,
      chatbotId: bot.id,
      botName: bot.name,
      conversationId: human.data.conversationId ?? null,
      email: human.data.email || "",
    });
    return reply({ handoff: true, conversationId });
  }

  const parsed = messageSchema.safeParse(body);
  if (!parsed.success) return reply({ error: "invalid_message", message: "Type a shorter, non-empty message." }, 400);

  // Once a person has taken over, the bot stays quiet and nothing is charged.
  if (
    parsed.data.conversationId &&
    (await addVisitorMessage(bot.workspace_id, bot.id, parsed.data.conversationId, parsed.data.message))
  ) {
    return reply({ handoff: true, conversationId: parsed.data.conversationId });
  }

  // Visitors never see why the owner's side is not ready.
  const unavailable = { error: "unavailable", message: "The assistant is not available right now." };
  if (!aiConfigured()) return reply(unavailable, 503);

  const cost = CREDIT_COSTS.chatbot_message;
  const balance = await consumeCreditsTx(bot.workspace_id, 0, "chatbot_message");
  if (!balance.ok || (balance.remaining !== null && balance.remaining < cost)) {
    return reply(unavailable, 503);
  }

  let answer: { reply: string; sources: string[] };
  try {
    answer = await answerChatbot({
      workspaceId: bot.workspace_id,
      chatbotId: bot.id,
      bot: {
        name: bot.name,
        systemPrompt: bot.system_prompt,
        personality: bot.personality,
        model: bot.model,
        temperature: Number(bot.temperature),
      },
      message: parsed.data.message,
      history: parsed.data.history,
    });
  } catch {
    return reply(unavailable, 502);
  }

  const replyId = randomUUID();
  await consumeCreditsTx(bot.workspace_id, cost, "chatbot_message", { chatbot_id: bot.id, channel: "website" });
  const conversationId = await persistConversation({
    workspaceId: bot.workspace_id,
    chatbotId: bot.id,
    conversationId: parsed.data.conversationId ?? null,
    userMessage: parsed.data.message,
    reply: answer.reply,
    replyId,
    credits: cost,
  });

  return reply({ reply: answer.reply, sources: answer.sources, conversationId });
}
