import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { aiConfigured } from "@/lib/ai";
import { answerChatbot, persistConversation } from "@/lib/chatbot";
import { isDbConfigured } from "@/lib/db/config";
import { consumeCreditsTx } from "@/lib/db/credits";
import { requirePool } from "@/lib/db/pool";
import { addVisitorMessage, askForHuman } from "@/lib/inbox";
import { CREDIT_COSTS } from "@/lib/plans";
import { rateLimited } from "@/lib/rate-limit";
import { recentTurns, sendTelegram, telegramChannel, telegramConversation } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Telegram repeats an update until it gets an answer; each is handled once. */
const seen = new Set<string>();

const ok = () => NextResponse.json({ ok: true });

function sameSecret(given: string, expected: string) {
  return given.length === expected.length && timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const channel = isDbConfigured() && id.length <= 36 ? await telegramChannel(id) : null;
  if (!channel || !sameSecret(request.headers.get("x-telegram-bot-api-secret-token") ?? "", channel.secret)) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const update: any = await request.json().catch(() => null);
  const message = update?.message;
  const text = typeof message?.text === "string" ? message.text.trim().slice(0, 2_000) : "";
  // Private chats only: in a group the bot would answer everyone.
  if (!text || message.chat?.type !== "private") return ok();

  const key = `${id}:${update.update_id}`;
  if (seen.has(key)) return ok();
  seen.add(key);
  if (seen.size > 2_000) seen.clear();

  const chatId = String(message.chat.id);
  if (rateLimited(`tg:${id}:${chatId}`, 10, 60) || rateLimited(`tg:${id}`, 300, 3600)) return ok();

  const [bots] = await requirePool().query<RowDataPacket[]>(
    "SELECT name, system_prompt, personality, model, temperature FROM chatbots WHERE id = ? AND status = 'active' LIMIT 1",
    [id],
  );
  const bot = bots[0];
  if (!bot) return ok();

  const reply = (words: string) => sendTelegram(channel.token, chatId, words).catch((error) => console.error("[telegram]", error.message));

  if (text === "/start") {
    await reply(`Hi! I am ${bot.name}. Ask me anything, or send /human to talk to a person.`);
    return ok();
  }

  const conversation = await telegramConversation(channel, chatId, String(message.from?.first_name ?? ""));

  if (text === "/human") {
    if (rateLimited(`handoff:${id}:${chatId}`, 3, 600)) return ok();
    await askForHuman({ workspaceId: channel.workspaceId, chatbotId: id, botName: bot.name, conversationId: conversation.id, email: "" });
    await reply("A person has been told and will reply here.");
    return ok();
  }

  // Once a person has taken over, the bot stays quiet and nothing is charged.
  if (await addVisitorMessage(channel.workspaceId, id, conversation.id, text)) return ok();

  const unavailable = "The assistant is not available right now. Send /human to reach a person.";
  const cost = CREDIT_COSTS.chatbot_message;
  const balance = aiConfigured() ? await consumeCreditsTx(channel.workspaceId, 0, "chatbot_message") : null;
  if (!balance?.ok || (balance.remaining !== null && balance.remaining < cost)) {
    await reply(unavailable);
    return ok();
  }

  try {
    const answer = await answerChatbot({
      workspaceId: channel.workspaceId,
      chatbotId: id,
      bot: {
        name: bot.name,
        systemPrompt: bot.system_prompt,
        personality: bot.personality,
        model: bot.model,
        temperature: Number(bot.temperature),
      },
      message: text,
      history: await recentTurns(conversation.id),
    });
    await sendTelegram(channel.token, chatId, answer.reply);
    await consumeCreditsTx(channel.workspaceId, cost, "chatbot_message", { chatbot_id: id, channel: "telegram" });
    await persistConversation({
      workspaceId: channel.workspaceId,
      chatbotId: id,
      conversationId: conversation.id,
      userMessage: text,
      reply: answer.reply,
      credits: cost,
    });
  } catch (error) {
    console.error("[telegram]", error instanceof Error ? error.message : error);
    await reply(unavailable);
  }
  return ok();
}
