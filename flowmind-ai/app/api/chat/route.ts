import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { AI_SETUP_HINT, aiChat, aiConfigured, type ChatTurn } from "@/lib/ai";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { requirePool } from "@/lib/db/pool";
import { CREDIT_COSTS } from "@/lib/plans";
import { rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [threads] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, title FROM chat_threads WHERE workspace_id = ? AND user_id = ? ORDER BY updated_at DESC LIMIT 100",
    [ctx.workspace.id, ctx.user.id],
  );
  return NextResponse.json({ threads });
}

const schema = z.object({ threadId: z.string().max(36).optional(), message: z.string().trim().min(1).max(12_000) });

/** One question to the AI assistant; the conversation is private to the signed-in user. */
export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Write a message of up to 12,000 characters.");
  if (rateLimited(`chat:${ctx.user.id}`, 30, 60)) return fail("Please wait a moment.", 429, "rate_limited");
  if (!aiConfigured()) return fail(AI_SETUP_HINT, 503, "ai_unavailable");
  if (!checkCredits(ctx, CREDIT_COSTS.chatbot_message).ok) return fail("No credits left this month.", 402, "credits_exhausted");

  const pool = requirePool();
  let { threadId } = parsed.data;
  let history: ChatTurn[] = [];
  if (threadId) {
    const [owned] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM chat_threads WHERE id = ? AND workspace_id = ? AND user_id = ?",
      [threadId, ctx.workspace.id, ctx.user.id],
    );
    if (!owned.length) return fail("Chat not found.", 404, "not_found");
    const [rows] = await pool.query<RowDataPacket[]>(
      "SELECT role, content FROM chat_turns WHERE thread_id = ? ORDER BY created_at DESC LIMIT 20",
      [threadId],
    );
    history = rows.reverse().map((row) => ({ role: row.role, content: String(row.content) }) as ChatTurn);
  }

  let reply: string;
  try {
    reply = await aiChat({
      maxTokens: 1_500,
      messages: [
        { role: "system", content: "You are a helpful assistant. Answer in the user's language. Use markdown when it helps." },
        ...history,
        { role: "user", content: parsed.data.message },
      ],
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "The AI request failed.", 502, "ai_failed");
  }
  await consumeCredits(ctx, { action: "chatbot_message", metadata: { feature: "chat" } });

  if (!threadId) {
    threadId = randomUUID();
    await pool.query("INSERT INTO chat_threads (id, workspace_id, user_id, title) VALUES (?, ?, ?, ?)", [
      threadId,
      ctx.workspace.id,
      ctx.user.id,
      parsed.data.message.replace(/\s+/g, " ").slice(0, 80),
    ]);
  } else {
    await pool.query("UPDATE chat_threads SET updated_at = CURRENT_TIMESTAMP(3) WHERE id = ?", [threadId]);
  }
  for (const [role, content, offset] of [["user", parsed.data.message, 0], ["assistant", reply, 1000]] as const) {
    await pool.query(
      "INSERT INTO chat_turns (id, workspace_id, thread_id, role, content, created_at) VALUES (?, ?, ?, ?, ?, DATE_ADD(CURRENT_TIMESTAMP(3), INTERVAL ? MICROSECOND))",
      [randomUUID(), ctx.workspace.id, threadId, role, content, offset],
    );
  }
  return NextResponse.json({ threadId, reply });
}
