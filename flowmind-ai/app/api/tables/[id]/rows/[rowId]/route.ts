import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { cleanCells } from "@/lib/tables";
import { findTable } from "@/lib/tables-db";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string; rowId: string }> };

export async function PATCH(request: Request, props: Props) {
  const { id, rowId } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const table = await findTable(id, ctx.workspace.id);
  if (!table) return fail("Table not found.", 404, "not_found");
  const body = (await request.json().catch(() => null)) as { cells?: Record<string, unknown> } | null;
  if (!body?.cells || typeof body.cells !== "object") return fail("Nothing to change.");
  const { cells, errors } = cleanCells(table.columns, body.cells);
  if (errors.length) return fail(errors[0]);
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT cells FROM data_rows WHERE id = ? AND table_id = ?", [rowId, id]);
  if (!rows.length) return fail("Row not found.", 404, "not_found");
  const next = { ...JSON.parse(String(rows[0].cells)), ...cells };
  await pool.query("UPDATE data_rows SET cells = ? WHERE id = ?", [JSON.stringify(next), rowId]);
  return NextResponse.json({ cells: next });
}

export async function DELETE(_request: Request, props: Props) {
  const { id, rowId } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [result] = await requirePool().query<ResultSetHeader>(
    "DELETE FROM data_rows WHERE id = ? AND table_id = ? AND workspace_id = ?",
    [rowId, id, ctx.workspace.id],
  );
  if (!result.affectedRows) return fail("Row not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}
