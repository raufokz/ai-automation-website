import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, title, content, share_token AS shareToken, updated_at FROM docs WHERE id = ? AND workspace_id = ?",
    [id, ctx.workspace.id],
  );
  if (!rows.length) return fail("Page not found.", 404, "not_found");
  return NextResponse.json({ doc: rows[0] });
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z
    .object({ title: z.string().trim().max(255).optional(), content: z.string().max(500_000).optional(), shared: z.boolean().optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("This page is too long to save.");
  const { title, content, shared } = parsed.data;
  const pool = requirePool();
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE docs SET title = COALESCE(?, title), content = COALESCE(?, content), updated_at = UTC_TIMESTAMP() WHERE id = ? AND workspace_id = ?",
    [title === undefined ? null : title || "Untitled", content ?? null, id, ctx.workspace.id],
  );
  if (!result.affectedRows) return fail("Page not found.", 404, "not_found");

  let shareToken: string | null | undefined;
  if (shared !== undefined) {
    shareToken = shared ? randomUUID() : null;
    await pool.query("UPDATE docs SET share_token = ? WHERE id = ? AND workspace_id = ?", [shareToken, id, ctx.workspace.id]);
  }
  return NextResponse.json({ ok: true, shareToken });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT parent_id FROM docs WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  if (!rows.length) return fail("Page not found.", 404, "not_found");
  // Sub-pages move up one level instead of disappearing with their parent.
  await pool.query("UPDATE docs SET parent_id = ? WHERE parent_id = ? AND workspace_id = ?", [rows[0].parent_id, id, ctx.workspace.id]);
  await pool.query("DELETE FROM docs WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  return NextResponse.json({ ok: true });
}
