import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { taskSchema } from "@/lib/projects";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = taskSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the task.");
  const task = parsed.data;
  const pool = requirePool();
  const [project] = await pool.query<RowDataPacket[]>("SELECT id FROM projects WHERE id = ? AND workspace_id = ?", [
    task.projectId,
    ctx.workspace.id,
  ]);
  if (!project.length) return fail("Project not found.", 404, "not_found");
  const id = randomUUID();
  await pool.query(
    `INSERT INTO tasks (id, workspace_id, project_id, title, description, status, priority, assignee_id, start_date, due_date, estimate_hours, spent_hours)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, ctx.workspace.id, task.projectId, task.title, task.description, task.status, task.priority, task.assigneeId || null, task.startDate ?? null, task.dueDate ?? null, task.estimateHours, task.spentHours],
  );
  return NextResponse.json({ id }, { status: 201 });
}
