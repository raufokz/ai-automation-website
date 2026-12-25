import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { cleanCells, MAX_ROWS } from "@/lib/tables";
import { findTable } from "@/lib/tables-db";

export const dynamic = "force-dynamic";

/** Adds one row, or many at once when a CSV is imported. */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const table = await findTable(id, ctx.workspace.id);
  if (!table) return fail("Table not found.", 404, "not_found");
  const parsed = z.object({ rows: z.array(z.record(z.unknown())).min(1).max(1_000) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Send between 1 and 1,000 rows.");

  const pool = requirePool();
  const [count] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS n, COALESCE(MAX(position), 0) AS last FROM data_rows WHERE table_id = ?",
    [id],
  );
  if (Number(count[0].n) + parsed.data.rows.length > MAX_ROWS) return fail(`A table can hold ${MAX_ROWS.toLocaleString("en-US")} rows.`);

  let position = Number(count[0].last);
  let skipped = 0;
  const added = parsed.data.rows.map((input) => {
    const { cells, errors } = cleanCells(table.columns, input);
    skipped += errors.length;
    return { id: randomUUID(), cells };
  });
  await pool.query("INSERT INTO data_rows (id, workspace_id, table_id, cells, position) VALUES ?", [
    added.map((row) => [row.id, ctx.workspace.id, id, JSON.stringify(row.cells), ++position]),
  ]);
  return NextResponse.json({ rows: added, skippedCells: skipped }, { status: 201 });
}
