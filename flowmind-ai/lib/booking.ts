import "server-only";

import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { ensureSchema } from "./db/migrate";
import { requirePool } from "./db/pool";
import { workspaceSender } from "./system-mail";
import { zonedToUtc, dateInZone, type Availability } from "./timezone";

export interface BookingPage {
  id: string;
  workspaceId: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  bufferMinutes: number;
  noticeHours: number;
  daysAhead: number;
  location: string;
  timezone: string;
  availability: Availability;
  active: boolean;
}

export function mapBookingPage(row: RowDataPacket): BookingPage {
  let availability: Availability = {};
  try {
    availability = JSON.parse(String(row.availability || "{}"));
  } catch {
    availability = {};
  }
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    slug: row.slug,
    title: row.title,
    description: row.description ?? "",
    durationMinutes: row.duration_minutes,
    bufferMinutes: row.buffer_minutes,
    noticeHours: row.notice_hours,
    daysAhead: row.days_ahead,
    location: row.location ?? "",
    timezone: row.timezone,
    availability,
    active: Boolean(row.active),
  };
}

export async function findBookingPage(slug: string): Promise<BookingPage | null> {
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>(
    "SELECT * FROM booking_pages WHERE slug = ? AND active = 1 LIMIT 1",
    [slug],
  );
  return rows[0] ? mapBookingPage(rows[0]) : null;
}

export const sqlDate = (date: Date) => date.toISOString().slice(0, 19).replace("T", " ");
export const fromSql = (value: string) => new Date(`${value.replace(" ", "T")}Z`);

/** Start times (UTC) still free on this page, inside its booking window. */
export async function freeSlots(
  page: BookingPage,
  query: (sql: string, values: unknown[]) => Promise<RowDataPacket[]> = async (sql, values) =>
    (await requirePool().query<RowDataPacket[]>(sql, values))[0],
): Promise<Date[]> {
  const earliest = Date.now() + page.noticeHours * 3_600_000;
  // Bookings on any page of the workspace block the time: it is the same person.
  const taken = (
    await query(
      `SELECT starts_at, ends_at FROM bookings
        WHERE workspace_id = ? AND status = 'confirmed' AND ends_at > UTC_TIMESTAMP()`,
      [page.workspaceId],
    )
  ).map((row) => [fromSql(row.starts_at).getTime(), fromSql(row.ends_at).getTime()] as const);

  const slots: Date[] = [];
  const today = dateInZone(new Date(), page.timezone);
  const buffer = page.bufferMinutes * 60_000;
  const length = page.durationMinutes * 60_000;

  for (let offset = 0; offset <= page.daysAhead; offset += 1) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    const range = page.availability[String(day.getUTCDay())];
    if (!range) continue;
    const [fromHour, fromMinute] = range[0].split(":").map(Number);
    const [toHour, toMinute] = range[1].split(":").map(Number);
    const step = page.durationMinutes + page.bufferMinutes;
    for (let minute = fromHour * 60 + fromMinute; minute + page.durationMinutes <= toHour * 60 + toMinute; minute += step) {
      const start = zonedToUtc(
        day.getUTCFullYear(),
        day.getUTCMonth() + 1,
        day.getUTCDate(),
        Math.floor(minute / 60),
        minute % 60,
        page.timezone,
      );
      const at = start.getTime();
      if (at < earliest) continue;
      if (taken.some(([begin, end]) => at < end + buffer && at + length + buffer > begin)) continue;
      slots.push(start);
    }
  }
  return slots;
}

function icsText(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
}

export function calendarFile(booking: { id: string; startsAt: Date; endsAt: Date; title: string; location: string; description: string }) {
  const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//AI Automation//Booking//EN",
    "BEGIN:VEVENT",
    `UID:${booking.id}`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(booking.startsAt)}`,
    `DTEND:${stamp(booking.endsAt)}`,
    `SUMMARY:${icsText(booking.title)}`,
    `LOCATION:${icsText(booking.location)}`,
    `DESCRIPTION:${icsText(booking.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/** Reserve a slot. Returns null when someone else took it first. */
export async function createBooking(
  page: BookingPage,
  start: Date,
  guest: { name: string; email: string; notes: string },
): Promise<{ id: string; cancelToken: string; endsAt: Date } | null> {
  const connection = await requirePool().getConnection();
  try {
    await connection.beginTransaction();
    // One booking at a time per workspace, so two visitors cannot take one slot.
    await connection.query("SELECT id FROM workspaces WHERE id = ? FOR UPDATE", [page.workspaceId]);
    const free = await freeSlots(page, async (sql, values) => (await connection.query<RowDataPacket[]>(sql, values))[0]);
    if (!free.some((slot) => slot.getTime() === start.getTime())) {
      await connection.rollback();
      return null;
    }
    const id = randomUUID();
    const cancelToken = randomUUID();
    const endsAt = new Date(start.getTime() + page.durationMinutes * 60_000);
    await connection.query(
      `INSERT INTO bookings (id, workspace_id, page_id, name, email, notes, starts_at, ends_at, cancel_token)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, page.workspaceId, page.id, guest.name, guest.email, guest.notes, sqlDate(start), sqlDate(endsAt), cancelToken],
    );
    await connection.commit();
    return { id, cancelToken, endsAt };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function ownerEmails(workspaceId: string) {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT u.email FROM members m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? AND m.role = 'owner' AND m.status = 'active' LIMIT 3`,
    [workspaceId],
  );
  return rows.map((row) => String(row.email));
}

/** Put the guest in the CRM and email both sides. Failures here never undo the booking. */
export async function afterBooking(
  page: BookingPage,
  booking: { id: string; cancelToken: string; startsAt: Date; endsAt: Date },
  guest: { name: string; email: string; notes: string },
  appUrl: string,
): Promise<{ emailed: boolean }> {
  const pool = requirePool();
  try {
    const [existing] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM contacts WHERE workspace_id = ? AND email = ? LIMIT 1",
      [page.workspaceId, guest.email],
    );
    if (!existing.length) {
      await pool.query(
        `INSERT INTO contacts (id, workspace_id, name, email, tags, notes, source, last_contacted_at)
         VALUES (?, ?, ?, ?, '["booking"]', ?, 'Booking page', UTC_TIMESTAMP())`,
        [randomUUID(), page.workspaceId, guest.name, guest.email, guest.notes],
      );
    }
    await pool.query(
      "INSERT INTO activities (id, workspace_id, type, title, description, metadata) VALUES (?, ?, 'crm', ?, ?, '{}')",
      [randomUUID(), page.workspaceId, `New booking: ${page.title}`, `${guest.name} booked ${booking.startsAt.toISOString()}`],
    );
  } catch (error) {
    console.error("[booking] CRM update failed:", error instanceof Error ? error.message : error);
  }

  const sender = await workspaceSender(page.workspaceId);
  if (!sender) return { emailed: false };

  const when = new Intl.DateTimeFormat("en-US", { dateStyle: "full", timeStyle: "short", timeZone: page.timezone }).format(
    booking.startsAt,
  );
  const cancel = appUrl ? `${appUrl}/book/cancel/${booking.cancelToken}` : "";
  const invite = {
    filename: "invite.ics",
    contentType: "text/calendar",
    content: calendarFile({ ...booking, title: page.title, location: page.location, description: page.description }),
  };
  const details = `${page.title}\n${when} (${page.timezone})\n${page.location}`.trim();

  const sent = await sender.send({
    to: guest.email,
    toName: guest.name,
    subject: `Confirmed: ${page.title}`,
    text: `Hi ${guest.name},\n\nYour booking is confirmed.\n\n${details}${cancel ? `\n\nNeed to cancel? ${cancel}` : ""}`,
    attachments: [invite],
  });
  for (const owner of await ownerEmails(page.workspaceId)) {
    await sender.send({
      to: owner,
      subject: `New booking from ${guest.name}`,
      text: `${details}\n\n${guest.name} <${guest.email}>\n${guest.notes}`,
      attachments: [invite],
    });
  }
  return { emailed: sent.ok };
}


