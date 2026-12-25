import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { bookingPageSchema } from "@/lib/booking-schema";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function PUT(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = bookingPageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const page = parsed.data;
  const pool = requirePool();
  const [taken] = await pool.query<RowDataPacket[]>("SELECT id FROM booking_pages WHERE slug = ? AND id <> ? LIMIT 1", [
    page.slug,
    id,
  ]);
  if (taken.length) return fail("That link name is already taken. Choose another.", 409, "slug_taken");

  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE booking_pages SET slug = ?, title = ?, description = ?, duration_minutes = ?, buffer_minutes = ?, notice_hours = ?,
       days_ahead = ?, location = ?, timezone = ?, availability = ?, active = ? WHERE id = ? AND workspace_id = ?`,
    [
      page.slug,
      page.title,
      page.description,
      page.durationMinutes,
      page.bufferMinutes,
      page.noticeHours,
      page.daysAhead,
      page.location,
      page.timezone,
      JSON.stringify(page.availability),
      page.active ? 1 : 0,
      id,
      ctx.workspace.id,
    ],
  );
  if (!result.affectedRows) return fail("Booking page not found.", 404, "not_found");
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  if (ctx.role === "member") return fail("Only owners and admins can delete booking pages.", 403, "forbidden");
  await requirePool().query("DELETE FROM booking_pages WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  return NextResponse.json({ ok: true });
}
