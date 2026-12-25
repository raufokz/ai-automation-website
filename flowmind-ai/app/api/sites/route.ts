import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [sites] = await requirePool().query<RowDataPacket[]>(
    "SELECT id, name, domain FROM sites WHERE workspace_id = ? ORDER BY created_at",
    [ctx.workspace.id],
  );
  return NextResponse.json({ sites });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z
    .object({
      name: z.string().trim().max(120).default(""),
      domain: z
        .string()
        .trim()
        .toLowerCase()
        .transform((value) => value.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#:]/)[0])
        .refine((value) => /^(localhost|[a-z0-9-]+(\.[a-z0-9-]+)+)$/.test(value), "Enter a domain like example.com."),
    })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Enter a domain.");
  const pool = requirePool();
  const [count] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM sites WHERE workspace_id = ?", [ctx.workspace.id]);
  if (Number(count[0].n) >= 10) return fail("A workspace can track 10 websites.");
  const id = randomUUID();
  await pool.query("INSERT INTO sites (id, workspace_id, name, domain) VALUES (?, ?, ?, ?)", [
    id,
    ctx.workspace.id,
    parsed.data.name || parsed.data.domain,
    parsed.data.domain,
  ]);
  return NextResponse.json({ id }, { status: 201 });
}
