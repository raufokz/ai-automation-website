import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { MAX_RECORDING_BYTES, MAX_TOTAL_BYTES, MAX_WORKSPACE_BYTES, RECORDING_TYPES } from "@/lib/recordings";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT id, title, size_bytes AS size, duration_seconds AS duration, share_token AS token, created_at
       FROM recordings WHERE workspace_id = ? AND complete = 1 ORDER BY created_at DESC LIMIT 100`,
    [ctx.workspace.id],
  );
  return NextResponse.json({
    recordings: rows.map((row) => ({ ...row, size: Number(row.size), createdAt: `${String(row.created_at).replace(" ", "T")}Z` })),
  });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z
    .object({
      title: z.string().trim().min(1).max(255),
      mime: z.enum(RECORDING_TYPES as [string, ...string[]]),
      size: z.number().int().positive().max(MAX_RECORDING_BYTES, "Recordings can be up to 60 MB. Download this one instead."),
      duration: z.number().int().min(0).max(86_400),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "This recording cannot be saved.");

  const pool = requirePool();
  // Uploads that were abandoned half way do not keep using space.
  await pool.query("DELETE FROM recordings WHERE workspace_id = ? AND complete = 0 AND created_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)", [ctx.workspace.id]);
  const [used] = await pool.query<RowDataPacket[]>("SELECT COALESCE(SUM(size_bytes), 0) AS total FROM recordings WHERE workspace_id = ?", [ctx.workspace.id]);
  if (Number(used[0].total) + parsed.data.size > MAX_WORKSPACE_BYTES) {
    return fail("Your 200 MB of recording space is full. Delete an old recording first.", 413, "storage_full");
  }
  const [all] = await pool.query<RowDataPacket[]>("SELECT COALESCE(SUM(size_bytes), 0) AS total FROM recordings");
  if (Number(all[0].total) + parsed.data.size > MAX_TOTAL_BYTES) {
    return fail("Recording storage on this site is full. Download the video instead.", 413, "storage_full");
  }

  const id = randomUUID();
  await pool.query("INSERT INTO recordings (id, workspace_id, title, mime, size_bytes, duration_seconds, share_token) VALUES (?, ?, ?, ?, ?, ?, ?)", [
    id,
    ctx.workspace.id,
    parsed.data.title,
    parsed.data.mime,
    parsed.data.size,
    parsed.data.duration,
    randomUUID(),
  ]);
  return NextResponse.json({ id }, { status: 201 });
}
