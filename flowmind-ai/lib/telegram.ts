import "server-only";

import { randomBytes, randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { decryptSecret, encryptSecret } from "./crypto";
import { ensureSchema } from "./db/migrate";
import { requirePool } from "./db/pool";

/**
 * A chatbot answering on Telegram.
 *
 * The owner creates a bot with @BotFather (free) and saves its token here.
 * Telegram then delivers messages to /api/public/telegram/<chatbot id>, proving
 * itself with a secret header that only Telegram and this server know.
 */

export interface TelegramChannel {
  chatbotId: string;
  workspaceId: string;
  token: string;
  secret: string;
  username: string;
}

async function telegramApi<T>(token: string, method: string, body: Record<string, unknown> = {}): Promise<T> {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    signal: AbortSignal.timeout(15_000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await response.json().catch(() => null)) as { ok?: boolean; result?: T; description?: string } | null;
  if (!response.ok || !json?.ok) throw new Error(json?.description ?? `Telegram returned ${response.status}.`);
  return json.result as T;
}

export async function telegramChannel(chatbotId: string): Promise<TelegramChannel | null> {
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT chatbot_id, workspace_id, token, secret, username FROM chat_channels WHERE chatbot_id = ? AND kind = 'telegram' LIMIT 1",
    [chatbotId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    chatbotId: row.chatbot_id,
    workspaceId: row.workspace_id,
    token: decryptSecret(row.token),
    secret: row.secret,
    username: row.username,
  };
}

async function setChannelFlag(chatbotId: string, on: boolean) {
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT channels FROM chatbots WHERE id = ?", [chatbotId]);
  const raw = rows[0]?.channels;
  const channels = typeof raw === "string" ? JSON.parse(raw || "{}") : (raw ?? {});
  await pool.query("UPDATE chatbots SET channels = ? WHERE id = ?", [JSON.stringify({ ...channels, telegram: on }), chatbotId]);
}

export async function connectTelegram(workspaceId: string, chatbotId: string, token: string, appUrl: string) {
  await ensureSchema();
  const me = await telegramApi<{ username: string }>(token, "getMe");
  const pool = requirePool();
  const [taken] = await pool.query<RowDataPacket[]>(
    "SELECT chatbot_id FROM chat_channels WHERE kind = 'telegram' AND username = ? AND chatbot_id <> ? LIMIT 1",
    [me.username, chatbotId],
  );
  if (taken.length) throw new Error(`@${me.username} is already connected to another chatbot. Disconnect it there first.`);

  const secret = randomBytes(24).toString("hex");
  await telegramApi(token, "setWebhook", {
    url: `${appUrl}/api/public/telegram/${chatbotId}`,
    secret_token: secret,
    allowed_updates: ["message"],
    drop_pending_updates: true,
  });
  await pool.query(
    `REPLACE INTO chat_channels (chatbot_id, kind, workspace_id, token, secret, username) VALUES (?, 'telegram', ?, ?, ?, ?)`,
    [chatbotId, workspaceId, encryptSecret(token), secret, me.username],
  );
  await setChannelFlag(chatbotId, true);
  return me.username;
}

export async function disconnectTelegram(chatbotId: string) {
  const channel = await telegramChannel(chatbotId);
  if (!channel) return;
  // The bot may already be deleted at Telegram; forgetting it must still work.
  await telegramApi(channel.token, "deleteWebhook").catch(() => {});
  await requirePool().query("DELETE FROM chat_channels WHERE chatbot_id = ? AND kind = 'telegram'", [chatbotId]);
  await setChannelFlag(chatbotId, false);
}

export async function sendTelegram(token: string, chatId: string, text: string) {
  await telegramApi(token, "sendMessage", { chat_id: chatId, text: text.slice(0, 4_000) });
}

/** The conversation for one Telegram chat, created on its first message. */
export async function telegramConversation(channel: TelegramChannel, chatId: string, name: string) {
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, handoff FROM conversations WHERE chatbot_id = ? AND channel = 'telegram' AND external_id = ? ORDER BY created_at DESC LIMIT 1",
    [channel.chatbotId, chatId],
  );
  if (rows[0]) return { id: String(rows[0].id), handoff: Boolean(rows[0].handoff) };
  const id = randomUUID();
  await pool.query(
    "INSERT INTO conversations (id, workspace_id, chatbot_id, channel, visitor_label, external_id) VALUES (?, ?, ?, 'telegram', ?, ?)",
    [id, channel.workspaceId, channel.chatbotId, (name || "Telegram visitor").slice(0, 255), chatId],
  );
  await pool.query("UPDATE chatbots SET conversations_count = conversations_count + 1 WHERE id = ?", [channel.chatbotId]);
  return { id, handoff: false };
}

export async function recentTurns(conversationId: string) {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT role, content FROM messages WHERE conversation_id = ? AND role IN ('user', 'assistant')
      ORDER BY created_at DESC, role = 'assistant' DESC LIMIT 10`,
    [conversationId],
  );
  return rows.reverse().map((row) => ({ role: row.role as "user" | "assistant", content: String(row.content) }));
}
