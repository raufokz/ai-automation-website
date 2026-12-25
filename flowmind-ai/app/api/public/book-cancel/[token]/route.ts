import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail } from "@/lib/api/guard";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { workspaceSender } from "@/lib/system-mail";

export const dynamic = "force-dynamic";

async function find(token: string) {
  if (!isDbConfigured() || token.length > 36) return null;
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT b.id, b.workspace_id, b.name, b.starts_at, b.status, p.title
       FROM bookings b JOIN booking_pages p ON p.id = b.page_id WHERE b.cancel_token = ? LIMIT 1`,
    [token],
  );
  return rows[0] ?? null;
}

export async function GET(_request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const booking = await find(token);
  if (!booking) return fail("Booking not found.", 404, "not_found");
  return NextResponse.json({
    title: booking.title,
    name: booking.name,
    status: booking.status,
    startsAt: `${String(booking.starts_at).replace(" ", "T")}Z`,
  });
}

export async function POST(_request: Request, props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  const booking = await find(token);
  if (!booking) return fail("Booking not found.", 404, "not_found");
  if (booking.status === "confirmed") {
    const pool = requirePool();
    await pool.query("UPDATE bookings SET status = 'cancelled' WHERE id = ?", [booking.id]);
    const [owners] = await pool.query<RowDataPacket[]>(
      `SELECT u.email FROM members m JOIN users u ON u.id = m.user_id
        WHERE m.workspace_id = ? AND m.role = 'owner' AND m.status = 'active' LIMIT 3`,
      [booking.workspace_id],
    );
    const sender = await workspaceSender(booking.workspace_id);
    for (const owner of owners) {
      await sender?.send({
        to: owner.email,
        subject: `Booking cancelled by ${booking.name}`,
        text: `${booking.title} on ${booking.starts_at} (UTC) was cancelled by the guest.`,
      });
    }
  }
  return NextResponse.json({ ok: true });
}
