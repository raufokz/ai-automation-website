import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { mapTask, projectSchema } from "@/lib/projects";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const pool = requirePool();
  const [projects] = await pool.query<RowDataPacket[]>(
    "SELECT id, name, description, color, status FROM projects WHERE workspace_id = ? ORDER BY created_at",
    [ctx.workspace.id],
  );
  const [tasks] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM tasks WHERE workspace_id = ? ORDER BY created_at LIMIT 2000",
    [ctx.workspace.id],
  );
  const [members] = await pool.query<RowDataPacket[]>(
    `SELECT m.user_id AS id, COALESCE(NULLIF(m.full_name, ''), m.email) AS name
       FROM members m WHERE m.workspace_id = ? AND m.status = 'active'`,
    [ctx.workspace.id],
  );
  return NextResponse.json({ projects, tasks: tasks.map(mapTask), members });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = projectSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const id = randomUUID();
  await requirePool().query("INSERT INTO projects (id, workspace_id, name, description, color) VALUES (?, ?, ?, ?, ?)", [
    id,
    ctx.workspace.id,
    parsed.data.name,
    parsed.data.description,
    parsed.data.color,
  ]);
  return NextResponse.json({ id }, { status: 201 });
}
