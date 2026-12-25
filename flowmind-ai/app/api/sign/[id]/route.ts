import { NextResponse } from "next/server";
import type { ResultSetHeader } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  if (ctx.role === "member") return fail("Only owners and admins can delete documents.", 403, "forbidden");
  const [result] = await requirePool().query<ResultSetHeader>("DELETE FROM sign_requests WHERE id = ? AND workspace_id = ?", [
    id,
    ctx.workspace.id,
  ]);
  if (!result.affectedRows) return fail("Document not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}
