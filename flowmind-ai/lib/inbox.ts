import "server-only";

import { randomUUID } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { requirePool } from "./db/pool";
import { workspaceSender } from "./system-mail";
import { sendTelegram, telegramChannel } from "./telegram";

/** Live chat: the hand-over between the bot and a person. */

async function conversation(workspaceId: string, chatbotId: string, id: string) {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, handoff FROM conversations WHERE id = ? AND workspace_id = ? AND chatbot_id = ? LIMIT 1",
    [id, workspaceId, chatbotId],
  );
  return rows[0] ?? null;
}

export async function visitorThread(workspaceId: string, chatbotId: string, id: string) {
  const found = await conversation(workspaceId, chatbotId, id);
  if (!found) return null;
  const [messages] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, content FROM messages WHERE conversation_id = ? AND sender = 'agent' ORDER BY created_at LIMIT 200",
    [id],
  );
  return { handoff: Boolean(found.handoff), messages: messages.map((row) => ({ id: row.id, content: row.content })) };
}

async function insertMessage(workspaceId: string, chatbotId: string | null, conversationId: string, role: "user" | "assistant" | "system", content: string, sender = "") {
  const pool = requirePool();
  await pool.query(
    "INSERT INTO messages (id, workspace_id, conversation_id, chatbot_id, role, content, sender) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [randomUUID(), workspaceId, conversationId, chatbotId, role, content, sender],
  );
  await pool.query("UPDATE conversations SET last_message_at = UTC_TIMESTAMP(), status = 'open' WHERE id = ?", [conversationId]);
}

/** Store the visitor's message if a person is handling this chat. */
export async function addVisitorMessage(workspaceId: string, chatbotId: string, id: string, content: string) {
  const found = await conversation(workspaceId, chatbotId, id);
  if (!found?.handoff) return false;
  await insertMessage(workspaceId, chatbotId, id, "user", content);
  return true;
}

export async function askForHuman({
  workspaceId,
  chatbotId,
  botName,
  conversationId,
  email,
}: {
  workspaceId: string;
  chatbotId: string;
  botName: string;
  conversationId: string | null;
  email: string;
}) {
  const pool = requirePool();
  let id = conversationId && (await conversation(workspaceId, chatbotId, conversationId)) ? conversationId : null;
  if (!id) {
    id = randomUUID();
    await pool.query("INSERT INTO conversations (id, workspace_id, chatbot_id) VALUES (?, ?, ?)", [id, workspaceId, chatbotId]);
    await pool.query("UPDATE chatbots SET conversations_count = conversations_count + 1 WHERE id = ?", [chatbotId]);
  }
  const [changed] = await pool.query<ResultSetHeader>(
    "UPDATE conversations SET handoff = 1, status = 'open', visitor_email = IF(? = '', visitor_email, ?), last_message_at = UTC_TIMESTAMP() WHERE id = ? AND handoff = 0",
    [email, email, id],
  );
  if (!changed.affectedRows) {
    if (email) await pool.query("UPDATE conversations SET visitor_email = ? WHERE id = ?", [email, id]);
    return id;
  }
  await insertMessage(workspaceId, chatbotId, id, "system", `Visitor asked for a person.${email ? ` Email: ${email}` : ""}`);

  const [owners] = await pool.query<RowDataPacket[]>(
    `SELECT u.email FROM members m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? AND m.role = 'owner' AND m.status = 'active' LIMIT 3`,
    [workspaceId],
  );
  const sender = await workspaceSender(workspaceId);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ?? "";
  for (const owner of owners) {
    await sender?.send({
      to: owner.email,
      subject: `A visitor wants to talk to a person (${botName})`,
      text: `Open the inbox to reply: ${appUrl}/dashboard/inbox${email ? `\nVisitor email: ${email}` : ""}`,
    });
  }
  return id;
}

/** A reply typed by a person. Returns an error message, or null when it went out. */
export async function agentReply(workspaceId: string, id: string, content: string): Promise<"not_found" | string | null> {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT chatbot_id, channel, external_id FROM conversations WHERE id = ? AND workspace_id = ? LIMIT 1",
    [id, workspaceId],
  );
  if (!rows.length) return "not_found";
  // The website widget collects replies itself; Telegram has to be told.
  if (rows[0].channel === "telegram") {
    const channel = await telegramChannel(rows[0].chatbot_id);
    if (!channel) return "Telegram is no longer connected for this chatbot.";
    try {
      await sendTelegram(channel.token, String(rows[0].external_id), content);
    } catch (error) {
      return `Telegram did not accept the message: ${error instanceof Error ? error.message : "unknown error"}`;
    }
  }
  await requirePool().query("UPDATE conversations SET handoff = 1 WHERE id = ?", [id]);
  await insertMessage(workspaceId, rows[0].chatbot_id, id, "assistant", content, "agent");
  return null;
}
