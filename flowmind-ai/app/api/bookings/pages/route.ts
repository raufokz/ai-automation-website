import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { bookingPageSchema } from "@/lib/booking-schema";
import { mapBookingPage } from "@/lib/booking";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const pool = requirePool();
  const [pages] = await pool.query<RowDataPacket[]>(
    "SELECT * FROM booking_pages WHERE workspace_id = ? ORDER BY created_at",
    [ctx.workspace.id],
  );
  const [bookings] = await pool.query<RowDataPacket[]>(
    `SELECT b.id, b.name, b.email, b.notes, b.starts_at, b.status, p.title
       FROM bookings b JOIN booking_pages p ON p.id = b.page_id
      WHERE b.workspace_id = ? AND b.ends_at > UTC_TIMESTAMP() AND b.status = 'confirmed'
      ORDER BY b.starts_at LIMIT 100`,
    [ctx.workspace.id],
  );
  return NextResponse.json({
    pages: pages.map(mapBookingPage),
    bookings: bookings.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      notes: row.notes,
      title: row.title,
      startsAt: `${String(row.starts_at).replace(" ", "T")}Z`,
    })),
  });
}

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = bookingPageSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const page = parsed.data;
  const pool = requirePool();

  const [count] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM booking_pages WHERE workspace_id = ?", [
    ctx.workspace.id,
  ]);
  if (Number(count[0].n) >= 20) return fail("You can have up to 20 booking pages.");
  const [taken] = await pool.query<RowDataPacket[]>("SELECT id FROM booking_pages WHERE slug = ? LIMIT 1", [page.slug]);
  if (taken.length) return fail("That link name is already taken. Choose another.", 409, "slug_taken");

  await pool.query(
    `INSERT INTO booking_pages (id, workspace_id, slug, title, description, duration_minutes, buffer_minutes, notice_hours,
       days_ahead, location, timezone, availability, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      ctx.workspace.id,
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
    ],
  );
  return NextResponse.json({ ok: true }, { status: 201 });
}
