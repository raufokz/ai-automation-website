import { randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import type { TableColumn } from "@/lib/tables";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [tables] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, name FROM data_tables WHERE workspace_id = ? ORDER BY created_at",
    [ctx.workspace.id],
  );
  return NextResponse.json({ tables });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z.object({ name: z.string().trim().min(1).max(120) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Give the table a name.");
  const pool = requirePool();
  const [count] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM data_tables WHERE workspace_id = ?", [ctx.workspace.id]);
  if (Number(count[0].n) >= 25) return fail("A workspace can hold 25 tables.");

  const column = (name: string, type: TableColumn["type"], options: string[] = []): TableColumn => ({
    id: randomBytes(4).toString("hex"),
    name,
    type,
    options,
  });
  const id = randomUUID();
  await pool.query("INSERT INTO data_tables (id, workspace_id, name, columns_json) VALUES (?, ?, ?, ?)", [
    id,
    ctx.workspace.id,
    parsed.data.name,
    JSON.stringify([column("Name", "text"), column("Status", "select", ["Open", "Done"]), column("Date", "date")]),
  ]);
  return NextResponse.json({ id }, { status: 201 });
}
