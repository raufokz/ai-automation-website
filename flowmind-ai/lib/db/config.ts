/**
 * MySQL (XAMPP / MariaDB) configuration.
 *
 * AI Automation runs in two modes:
 *  - "connected": a MySQL database is configured, so real data and real auth
 *    are used.
 *  - "demo":      no database configured — the UI stays explorable with
 *    seeded, clearly labelled demo data.
 *
 * `DATABASE_URL` (mysql://user:pass@host:3306/flowmind) takes priority when
 * present; otherwise the individual MYSQL_* variables are used.
 */

interface ParsedUrl {
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
}

function parseDatabaseUrl(value: string | undefined): ParsedUrl {
  if (!value) return {};
  try {
    const url = new URL(value);
    if (url.protocol !== "mysql:" && url.protocol !== "mariadb:") return {};
    return {
      host: url.hostname || undefined,
      port: url.port ? Number(url.port) : undefined,
      user: decodeURIComponent(url.username) || undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined,
      database: url.pathname.replace(/^\//, "") || undefined,
    };
  } catch {
    return {};
  }
}

const fromUrl = parseDatabaseUrl(process.env.DATABASE_URL);

// A hosting panel can leave MYSQL_* entries behind, empty or copied from
// .env.example, so a usable DATABASE_URL wins over all of them.
const settings: ParsedUrl = fromUrl.database
  ? fromUrl
  : {
      host: process.env.MYSQL_HOST || undefined,
      port: Number(process.env.MYSQL_PORT) || undefined,
      user: process.env.MYSQL_USER || undefined,
      password: process.env.MYSQL_PASSWORD || undefined,
      database: process.env.MYSQL_DATABASE || undefined,
    };

// "localhost" can resolve to ::1, which MySQL accounts often do not allow.
export const DB_HOST = settings.host === "localhost" ? "127.0.0.1" : (settings.host ?? "127.0.0.1");
export const DB_PORT = settings.port ?? 3306;
export const DB_USER = settings.user ?? "root";
export const DB_PASSWORD = settings.password ?? "";
export const DB_NAME = settings.database ?? "flowmind";
export const DB_CONNECTION_LIMIT = Number(process.env.MYSQL_CONNECTION_LIMIT ?? 10);

/** True when a database is configured (and therefore demo mode is off). */
export function isDbConfigured() {
  return Boolean(process.env.MYSQL_DATABASE || process.env.DATABASE_URL);
}

/** Public origin used in emails, OAuth redirects and Stripe callbacks. */
export const APP_URL =
  process.env.NEXT_PUBLIC_APP_URL ??
  (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");

/** Auth providers are opt-in; password login always works when the DB is up. */
export const googleOAuthConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
