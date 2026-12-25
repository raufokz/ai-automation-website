import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { formSchema } from "@/lib/forms";
import { mapForm } from "@/lib/forms-db";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT f.*, (SELECT COUNT(*) FROM form_responses r WHERE r.form_id = f.id) AS responses
       FROM forms f WHERE f.workspace_id = ? ORDER BY f.created_at DESC`,
    [ctx.workspace.id],
  );
  return NextResponse.json({ forms: rows.map((row) => ({ ...mapForm(row), responses: Number(row.responses) })) });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = formSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const pool = requirePool();
  const [count] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM forms WHERE workspace_id = ?", [ctx.workspace.id]);
  if (Number(count[0].n) >= 30) return fail("A workspace can hold 30 forms.");

  const form = parsed.data;
  const id = randomUUID();
  const stem = form.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "form";
  await pool.query(
    `INSERT INTO forms (id, workspace_id, slug, title, description, fields, thanks, add_to_crm, notify, workflow_id, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      ctx.workspace.id,
      `${stem}-${randomBytes(4).toString("hex")}`,
      form.title,
      form.description,
      JSON.stringify(form.fields),
      form.thanks,
      form.addToCrm,
      form.notify,
      form.workflowId,
      form.active,
    ],
  );
  return NextResponse.json({ id }, { status: 201 });
}
