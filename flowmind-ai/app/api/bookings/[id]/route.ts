import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { workspaceSender } from "@/lib/system-mail";

export const dynamic = "force-dynamic";

/** The host cancels a booking and the guest is told. */
export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT b.name, b.email, p.title FROM bookings b JOIN booking_pages p ON p.id = b.page_id
      WHERE b.id = ? AND b.workspace_id = ? AND b.status = 'confirmed'`,
    [id, ctx.workspace.id],
  );
  if (!rows.length) return fail("Booking not found.", 404, "not_found");
  await pool.query("UPDATE bookings SET status = 'cancelled' WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  const sender = await workspaceSender(ctx.workspace.id);
  const result = await sender?.send({
    to: rows[0].email,
    toName: rows[0].name,
    subject: `Cancelled: ${rows[0].title}`,
    text: `Hi ${rows[0].name},\n\nYour booking "${rows[0].title}" has been cancelled. Please book another time if you still need it.`,
  });
  return NextResponse.json({ ok: true, guestEmailed: Boolean(result?.ok) });
}
