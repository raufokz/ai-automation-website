import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ id: string }> };

export async function GET(request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const pool = requirePool();
  const [owned] = await pool.query<RowDataPacket[]>("SELECT id FROM sites WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  if (!owned.length) return fail("Website not found.", 404, "not_found");

  const days = [1, 7, 30, 90].find((value) => String(value) === new URL(request.url).searchParams.get("days")) ?? 7;
  const where = "site_id = ? AND created_at >= UTC_TIMESTAMP() - INTERVAL ? DAY";
  const args = [id, days];
  const list = async (sql: string) => (await pool.query<RowDataPacket[]>(sql, args))[0];
  const top = (column: string, extra: string) =>
    list(`SELECT ${column} AS name, COUNT(*) AS count FROM page_views WHERE ${where} AND ${extra} GROUP BY ${column} ORDER BY count DESC LIMIT 10`);

  const [totals, series, pages, referrers, devices, events] = await Promise.all([
    // The visitor id changes every day, so this counts daily visitors.
    list(`SELECT COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM page_views WHERE ${where} AND event = ''`),
    list(`SELECT DATE(created_at) AS day, COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors
            FROM page_views WHERE ${where} AND event = '' GROUP BY DATE(created_at) ORDER BY day`),
    top("path", "event = ''"),
    top("referrer", "event = '' AND referrer <> ''"),
    top("device", "event = ''"),
    top("event", "event <> ''"),
  ]);
  return NextResponse.json({
    views: Number(totals[0].views),
    visitors: Number(totals[0].visitors),
    series: series.map((row) => ({ day: String(row.day), views: Number(row.views), visitors: Number(row.visitors) })),
    pages,
    referrers,
    devices,
    events,
  });
}

export async function DELETE(_request: Request, props: Props) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [result] = await requirePool().query<ResultSetHeader>("DELETE FROM sites WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  if (!result.affectedRows) return fail("Website not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}
