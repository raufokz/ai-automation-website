import "server-only";

import mysql from "mysql2/promise";
import { DB_CONNECTION_LIMIT, DB_HOST, DB_NAME, DB_PASSWORD, DB_PORT, DB_USER, isDbConfigured } from "./config";

/**
 * A single shared connection pool per Node process.
 *
 * The pool is cached on `globalThis` so Next.js hot reloads in development do
 * not leak connections. Every server-side query goes through this pool.
 */
type PoolGlobal = typeof globalThis & { __aiAutomationMysqlPool?: mysql.Pool };

export function getPool(): mysql.Pool | null {
  if (!isDbConfigured()) return null;

  const g = globalThis as PoolGlobal;
  if (!g.__aiAutomationMysqlPool) {
    g.__aiAutomationMysqlPool = mysql.createPool({
      host: DB_HOST,
      port: DB_PORT,
      user: DB_USER,
      password: DB_PASSWORD,
      database: DB_NAME,
      waitForConnections: true,
      connectionLimit: DB_CONNECTION_LIMIT,
      queueLimit: 0,
      charset: "utf8mb4",
      // Return DATETIME columns as strings; we normalise them to ISO strings in
      // the data layer so the UI always receives unambiguous UTC timestamps.
      dateStrings: true,
      // DECIMAL columns (deal values, plan prices) come back as numbers.
      decimalNumbers: true,
      supportBigNumbers: true,
      bigNumberStrings: false,
    });
    // Force UTC on every connection so DATETIME defaults and the credit
    // month boundary agree with the ISO strings the app stores and compares.
    g.__aiAutomationMysqlPool.on("connection", (connection) => {
      connection.query("SET time_zone = '+00:00'");
    });
  }
  return g.__aiAutomationMysqlPool;
}

/** Fail fast with a readable message when the DB is not configured. */
export function requirePool(): mysql.Pool {
  const pool = getPool();
  if (!pool) throw new Error("MySQL is not configured. Set MYSQL_DATABASE (or DATABASE_URL) in .env.local.");
  return pool;
}

export type Row = Record<string, unknown>;
