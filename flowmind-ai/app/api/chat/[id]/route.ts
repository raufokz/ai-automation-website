import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [turns] = await requirePool().query<RowDataPacket[]>(
    `SELECT t.role, t.content FROM chat_turns t JOIN chat_threads h ON h.id = t.thread_id
      WHERE h.id = ? AND h.workspace_id = ? AND h.user_id = ? ORDER BY t.created_at LIMIT 500`,
    [id, ctx.workspace.id, ctx.user.id],
  );
  if (!turns.length) return fail("Chat not found.", 404, "not_found");
  return NextResponse.json({ turns });
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [result] = await requirePool().query<ResultSetHeader>(
    "DELETE FROM chat_threads WHERE id = ? AND workspace_id = ? AND user_id = ?",
    [id, ctx.workspace.id, ctx.user.id],
  );
  if (!result.affectedRows) return fail("Chat not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}
