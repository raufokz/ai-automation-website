import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { columnsSchema, MAX_ROWS } from "@/lib/tables";
import { findTable } from "@/lib/tables-db";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function GET(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const table = await findTable(id, ctx.workspace.id);
  if (!table) return fail("Table not found.", 404, "not_found");
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, cells FROM data_rows WHERE table_id = ? ORDER BY position LIMIT ?",
    [id, MAX_ROWS],
  );
  return NextResponse.json({ table, rows: rows.map((row) => ({ id: row.id, cells: JSON.parse(String(row.cells)) })) });
}

export async function PATCH(request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const table = await findTable(id, ctx.workspace.id);
  if (!table) return fail("Table not found.", 404, "not_found");
  const parsed = z
    .object({ name: z.string().trim().min(1).max(120).optional(), columns: columnsSchema.optional() })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the table.");
  await requirePool().query("UPDATE data_tables SET name = ?, columns_json = ? WHERE id = ?", [
    parsed.data.name ?? table.name,
    JSON.stringify(parsed.data.columns ?? table.columns),
    id,
  ]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  if (!(await findTable(id, ctx.workspace.id))) return fail("Table not found.", 404, "not_found");
  await requirePool().query("DELETE FROM data_tables WHERE id = ?", [id]);
  return NextResponse.json({ ok: true });
}
