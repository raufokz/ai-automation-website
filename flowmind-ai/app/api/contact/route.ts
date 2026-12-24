import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { sendContactNotification } from "@/lib/auth/mail";
import { isDbConfigured } from "@/lib/db/config";
import { requirePool } from "@/lib/db/pool";
import { callerIp, rateLimited } from "@/lib/rate-limit";

/** Public contact form: each message becomes a CRM contact of the site owner. */

export const dynamic = "force-dynamic";

const schema = z.object({
  name: z.string().trim().min(1, "Please enter your name.").max(120),
  email: z.string().trim().toLowerCase().email("Please enter a valid email address.").max(200),
  message: z.string().trim().min(1, "Please write a message.").max(4_000),
  /** Honeypot: hidden from people, filled in by simple bots. */
  website: z.string().max(200).optional().default(""),
});

/**
 * The workspace that receives website messages: the one owned by
 * SITE_OWNER_EMAIL. In local development a lone workspace is used as well.
 */
async function ownerWorkspace(): Promise<{ workspaceId: string; email: string } | null> {
  const pool = requirePool();
  const ownerEmail = (process.env.SITE_OWNER_EMAIL ?? "").trim().toLowerCase();
  if (ownerEmail) {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT m.workspace_id FROM members m JOIN users u ON u.id = m.user_id
        WHERE u.email = ? AND m.role = 'owner' AND m.status = 'active'
        ORDER BY m.created_at LIMIT 1`,
      [ownerEmail],
    );
    return rows.length ? { workspaceId: String(rows[0].workspace_id), email: ownerEmail } : null;
  }
  if (process.env.NODE_ENV !== "development") return null;
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM workspaces LIMIT 2");
  return rows.length === 1 ? { workspaceId: String(rows[0].id), email: "" } : null;
}

export async function POST(request: Request) {
  if (rateLimited(`contact:${callerIp(request)}`, 5, 600) || rateLimited("contact:all", 100, 3600)) {
    return NextResponse.json({ message: "Too many messages. Please try again later." }, { status: 429 });
  }

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Check the form." }, { status: 400 });
  }
  const { name, email, message, website } = parsed.data;
  if (website) return NextResponse.json({ ok: true });

  const owner = isDbConfigured() ? await ownerWorkspace() : null;
  if (!owner) {
    return NextResponse.json(
      { error: "not_configured", message: "The online form is not set up yet. Please email us instead." },
      { status: 503 },
    );
  }

  const pool = requirePool();
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const note = `[${stamp} UTC] ${message}`;
  const [existing] = await pool.query<RowDataPacket[]>(
    "SELECT id, notes FROM contacts WHERE workspace_id = ? AND email = ? LIMIT 1",
    [owner.workspaceId, email],
  );
  if (existing.length) {
    await pool.query("UPDATE contacts SET notes = ? WHERE id = ?", [
      `${note}\n\n${existing[0].notes ?? ""}`.slice(0, 20_000),
      existing[0].id,
    ]);
  } else {
    await pool.query(
      `INSERT INTO contacts (id, workspace_id, name, email, tags, notes, source)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [randomUUID(), owner.workspaceId, name, email, JSON.stringify(["website"]), note, "Website form"],
    );
  }
  await pool.query(
    `INSERT INTO activities (id, workspace_id, type, title, description, metadata)
     VALUES (?, ?, 'crm', ?, ?, ?)`,
    [randomUUID(), owner.workspaceId, `Website message from ${name}`.slice(0, 255), message.slice(0, 500), "{}"],
  );
  if (owner.email) await sendContactNotification(owner.email, { name, email, message });

  return NextResponse.json({ ok: true });
}
