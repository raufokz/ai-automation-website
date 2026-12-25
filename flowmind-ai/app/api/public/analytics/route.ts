import { createHash } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { callerIp, rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const done = () => new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
const BOTS = /bot|crawl|spider|slurp|headless|preview|monitor|curl|wget/i;

/**
 * Receives page views from `/a.js`. No cookies: a visitor is a hash of the day,
 * the address and the browser, so nobody can be followed from day to day.
 * Always answers 204 so it tells a stranger nothing.
 */
export async function POST(request: Request) {
  const agent = request.headers.get("user-agent") ?? "";
  const ip = callerIp(request);
  if (!isDbConfigured() || !agent || BOTS.test(agent) || rateLimited(`hit:${ip}`, 120, 60)) return done();
  const text = await request.text().catch(() => "");
  if (text.length > 2_000) return done();
  let body: { s?: string; p?: string; r?: string; e?: string };
  try {
    body = JSON.parse(text) ?? {};
  } catch {
    return done();
  }
  const siteId = String(body.s ?? "").slice(0, 36);
  const path = String(body.p ?? "");
  if (!siteId || !path.startsWith("/") || rateLimited(`hit-site:${siteId}`, 6_000, 3600)) return done();

  await ensureSchema();
  const pool = requirePool();
  const [sites] = await pool.query<RowDataPacket[]>("SELECT workspace_id, domain FROM sites WHERE id = ?", [siteId]);
  if (!sites.length) return done();

  // Only count hits that come from the registered website.
  let host = "";
  try {
    host = new URL(request.headers.get("origin") ?? request.headers.get("referer") ?? "").hostname.replace(/^www\./, "");
  } catch {
    return done();
  }
  const domain = String(sites[0].domain);
  if (host !== domain && !host.endsWith(`.${domain}`)) return done();

  let referrer = "";
  try {
    const from = new URL(String(body.r ?? "")).hostname.replace(/^www\./, "");
    if (from && from !== host) referrer = from;
  } catch {
    // Direct visit.
  }
  const salt = process.env.TOOLS_ENCRYPTION_KEY || process.env.CRON_SECRET || siteId;
  const visitor = createHash("sha256")
    .update(`${new Date().toISOString().slice(0, 10)}|${salt}|${siteId}|${ip}|${agent}`)
    .digest("hex")
    .slice(0, 32);
  const device = /tablet|ipad/i.test(agent) ? "tablet" : /mobi|android|iphone/i.test(agent) ? "mobile" : "desktop";
  await pool.query(
    `INSERT INTO page_views (workspace_id, site_id, path, referrer, visitor, device, event, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())`,
    [sites[0].workspace_id, siteId, path.slice(0, 400), referrer.slice(0, 190), visitor, device, String(body.e ?? "").slice(0, 80)],
  );
  return done();
}
