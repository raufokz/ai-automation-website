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

export const DB_HOST = process.env.MYSQL_HOST ?? fromUrl.host ?? "127.0.0.1";
export const DB_PORT = Number(process.env.MYSQL_PORT ?? fromUrl.port ?? 3306);
export const DB_USER = process.env.MYSQL_USER ?? fromUrl.user ?? "root";
export const DB_PASSWORD = process.env.MYSQL_PASSWORD ?? fromUrl.password ?? "";
export const DB_NAME = process.env.MYSQL_DATABASE ?? fromUrl.database ?? "flowmind";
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
