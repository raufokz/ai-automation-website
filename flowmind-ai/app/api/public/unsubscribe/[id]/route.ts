import type { RowDataPacket } from "mysql2";
import { isDbConfigured } from "@/lib/db/config";
import { requirePool } from "@/lib/db/pool";
import { callerIp, rateLimited } from "@/lib/rate-limit";

/**
 * Unsubscribe link in campaign emails. Opening it only shows a button, so mail
 * scanners that follow links do not unsubscribe people by accident.
 */

export const dynamic = "force-dynamic";

function page(body: string, status = 200) {
  return new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Email preferences</title><body style="font-family:system-ui;padding:3rem 1.5rem;text-align:center;color:#1f2a47">${body}</body>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } },
  );
}

export function GET() {
  return page(
    '<h1>Unsubscribe</h1><p>Stop receiving marketing emails from this sender?</p><form method="post"><button style="padding:.7rem 1.4rem;border:0;border-radius:8px;background:#3f7bf7;color:#fff;font-size:1rem;cursor:pointer">Unsubscribe</button></form>',
  );
}

export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (rateLimited(`unsubscribe:${callerIp(request)}`, 20, 600)) return page("<p>Please try again later.</p>", 429);
  if (!isDbConfigured()) return page("<p>This link is not available right now.</p>", 503);

  const pool = requirePool();
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id, tags FROM contacts WHERE id = ? LIMIT 1", [
    params.id.slice(0, 36),
  ]);
  if (rows.length) {
    const tags: string[] =
      typeof rows[0].tags === "string" ? JSON.parse(rows[0].tags || "[]") : (rows[0].tags ?? []);
    if (!tags.includes("unsubscribed")) {
      await pool.query("UPDATE contacts SET tags = ? WHERE id = ?", [JSON.stringify([...tags, "unsubscribed"]), rows[0].id]);
    }
  }
  return page("<h1>You are unsubscribed</h1><p>You will not receive further campaign emails.</p>");
}
