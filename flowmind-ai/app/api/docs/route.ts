import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const search = new URL(request.url).searchParams.get("q")?.trim().slice(0, 100) ?? "";
  const like = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT id, parent_id AS parentId, title FROM docs
      WHERE workspace_id = ? ${search ? "AND (title LIKE ? OR content LIKE ?)" : ""}
      ORDER BY title LIMIT 500`,
    search ? [ctx.workspace.id, like, like] : [ctx.workspace.id],
  );
  return NextResponse.json({ docs: rows });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z
    .object({ title: z.string().trim().max(255).default("Untitled"), parentId: z.string().max(36).nullable().optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Could not create the page.");
  const pool = requirePool();
  let parentId = parsed.data.parentId ?? null;
  if (parentId) {
    const [parent] = await pool.query<RowDataPacket[]>("SELECT id FROM docs WHERE id = ? AND workspace_id = ?", [parentId, ctx.workspace.id]);
    if (!parent.length) parentId = null;
  }
  const id = randomUUID();
  await pool.query("INSERT INTO docs (id, workspace_id, parent_id, title, content) VALUES (?, ?, ?, ?, '')", [
    id,
    ctx.workspace.id,
    parentId,
    parsed.data.title || "Untitled",
  ]);
  return NextResponse.json({ id }, { status: 201 });
}
