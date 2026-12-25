import { NextResponse } from "next/server";
import type { ResultSetHeader } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { taskSchema } from "@/lib/projects";

export const dynamic = "force-dynamic";

const COLUMNS = {
  title: "title",
  description: "description",
  status: "status",
  priority: "priority",
  assigneeId: "assignee_id",
  startDate: "start_date",
  dueDate: "due_date",
  estimateHours: "estimate_hours",
  spentHours: "spent_hours",
} as const;

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const body = await request.json().catch(() => null);
  const parsed = taskSchema.partial().safeParse(body);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the task.");

  // Only the fields that were sent: defaults must not overwrite the rest.
  const changes = Object.entries(COLUMNS).filter(([key]) => body && Object.prototype.hasOwnProperty.call(body, key));
  if (!changes.length) return fail("Nothing to change.");
  const values = changes.map(([key]) => (parsed.data as Record<string, unknown>)[key] ?? null);
  const [result] = await requirePool().query<ResultSetHeader>(
    `UPDATE tasks SET ${changes.map(([, column]) => `${column} = ?`).join(", ")} WHERE id = ? AND workspace_id = ?`,
    [...values, id, ctx.workspace.id],
  );
  if (!result.affectedRows) return fail("Task not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  await requirePool().query("DELETE FROM tasks WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  return NextResponse.json({ ok: true });
}
