import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { CHUNK_BYTES } from "@/lib/recordings";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function owned(id: string, workspaceId: string) {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, size_bytes, complete, share_token FROM recordings WHERE id = ? AND workspace_id = ?",
    [id, workspaceId],
  );
  return rows[0] ?? null;
}

/** One piece of the upload: PUT ?seq=0, 1, 2 … */
export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const recording = await owned(id, ctx.workspace.id);
  if (!recording || recording.complete) return fail("Recording not found.", 404, "not_found");
  const seq = Number(new URL(request.url).searchParams.get("seq"));
  const pieces = Math.ceil(Number(recording.size_bytes) / CHUNK_BYTES);
  if (!Number.isInteger(seq) || seq < 0 || seq >= pieces) return fail("Unexpected upload piece.");
  const data = Buffer.from(await request.arrayBuffer());
  const expected = seq === pieces - 1 ? Number(recording.size_bytes) - seq * CHUNK_BYTES : CHUNK_BYTES;
  if (data.length !== expected) return fail("The upload piece has the wrong size.");
  await requirePool().query("REPLACE INTO recording_chunks (recording_id, seq, data) VALUES (?, ?, ?)", [id, seq, data]);
  return NextResponse.json({ ok: true });
}

/** All pieces are up: make the recording visible. */
export async function POST(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const recording = await owned(id, ctx.workspace.id);
  if (!recording) return fail("Recording not found.", 404, "not_found");
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT COALESCE(SUM(LENGTH(data)), 0) AS total FROM recording_chunks WHERE recording_id = ?",
    [id],
  );
  if (Number(rows[0].total) !== Number(recording.size_bytes)) return fail("Part of the upload is missing. Try saving again.");
  await requirePool().query("UPDATE recordings SET complete = 1 WHERE id = ?", [id]);
  return NextResponse.json({ ok: true, token: recording.share_token });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  await requirePool().query("DELETE FROM recordings WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  return NextResponse.json({ ok: true });
}
