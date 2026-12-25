import type { RowDataPacket } from "mysql2";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { CHUNK_BYTES } from "@/lib/recordings";

export const dynamic = "force-dynamic";

const PART = 2 * 1024 * 1024;

/** Video bytes for anyone holding the share link, with Range support for seeking. */
export async function GET(request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  if (!isDbConfigured() || token.length !== 36) return new Response("Not found", { status: 404 });
  await ensureSchema();
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, mime, size_bytes FROM recordings WHERE share_token = ? AND complete = 1 LIMIT 1",
    [token],
  );
  if (!rows.length) return new Response("Not found", { status: 404 });
  const size = Number(rows[0].size_bytes);

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  let start = 0;
  let end = size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      end = Math.min(range[2] ? Number(range[2]) : size - 1, start + PART - 1, size - 1);
    } else {
      start = Math.max(0, size - Number(range[2]));
    }
  }
  if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });

  // Pieces are read one at a time, so a long video never sits in memory whole.
  let seq = Math.floor(start / CHUNK_BYTES);
  const last = Math.floor(end / CHUNK_BYTES);
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (seq > last) return controller.close();
      const [chunk] = await pool.query<RowDataPacket[]>("SELECT data FROM recording_chunks WHERE recording_id = ? AND seq = ?", [rows[0].id, seq]);
      if (!chunk.length) return controller.error(new Error("Missing video data"));
      const offset = seq * CHUNK_BYTES;
      const data = chunk[0].data as Buffer;
      controller.enqueue(new Uint8Array(data.subarray(Math.max(0, start - offset), Math.min(data.length, end - offset + 1))));
      seq += 1;
    },
  });

  const headers: Record<string, string> = {
    "Content-Type": rows[0].mime,
    "Content-Length": String(end - start + 1),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  };
  if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
  return new Response(body, { status: range ? 206 : 200, headers });
}
