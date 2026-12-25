import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { formSchema } from "@/lib/forms";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const pool = requirePool();
  const [owned] = await pool.query<RowDataPacket[]>("SELECT id FROM forms WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  if (!owned.length) return fail("Form not found.", 404, "not_found");
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, data, created_at FROM form_responses WHERE form_id = ? ORDER BY created_at DESC LIMIT 5000",
    [id],
  );
  return NextResponse.json({
    responses: rows.map((row) => ({ id: row.id, values: JSON.parse(String(row.data)), at: String(row.created_at) })),
  });
}

export async function PATCH(request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = formSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const form = parsed.data;
  const [result] = await requirePool().query<ResultSetHeader>(
    `UPDATE forms SET title = ?, description = ?, fields = ?, thanks = ?, add_to_crm = ?, notify = ?, workflow_id = ?, active = ?
      WHERE id = ? AND workspace_id = ?`,
    [form.title, form.description, JSON.stringify(form.fields), form.thanks, form.addToCrm, form.notify, form.workflowId, form.active, id, ctx.workspace.id],
  );
  if (!result.affectedRows) return fail("Form not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [result] = await requirePool().query<ResultSetHeader>("DELETE FROM forms WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  if (!result.affectedRows) return fail("Form not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}
