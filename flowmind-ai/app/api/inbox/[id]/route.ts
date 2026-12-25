import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { agentReply } from "@/lib/inbox";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT id, role, sender, content, created_at FROM messages
      WHERE conversation_id = ? AND workspace_id = ? ORDER BY created_at, role = 'assistant' LIMIT 300`,
    [id, ctx.workspace.id],
  );
  return NextResponse.json({
    messages: rows.map((row) => ({
      id: row.id,
      from: row.sender === "agent" ? "agent" : row.role,
      content: row.content,
      at: `${String(row.created_at).replace(" ", "T")}Z`,
    })),
  });
}

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z.object({ reply: z.string().trim().min(1).max(4_000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Type a reply.");
  const problem = await agentReply(ctx.workspace.id, id, parsed.data.reply);
  if (problem === "not_found") return fail("Conversation not found.", 404, "not_found");
  if (problem) return fail(problem, 502, "delivery_failed");
  return NextResponse.json({ ok: true });
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z
    .object({ handoff: z.boolean().optional(), status: z.enum(["open", "resolved"]).optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Nothing to change.");
  const { handoff, status } = parsed.data;
  // A resolved chat goes back to the bot for the visitor's next question.
  const takeOver = status === "resolved" ? false : handoff;
  const [result] = await requirePool().query<ResultSetHeader>(
    "UPDATE conversations SET handoff = COALESCE(?, handoff), status = COALESCE(?, status) WHERE id = ? AND workspace_id = ?",
    [takeOver === undefined ? null : Number(takeOver), status ?? null, id, ctx.workspace.id],
  );
  if (!result.affectedRows) return fail("Conversation not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}
