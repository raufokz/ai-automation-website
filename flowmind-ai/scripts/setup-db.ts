import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import mysql from "mysql2/promise";
import { dbSettings, loadEnv } from "./env";

/**
 * Create the FlowMind database (if missing) and apply `scripts/sql/schema.sql`.
 *
 * Usage: npm run db:setup
 * Safe to re-run: every table uses CREATE TABLE IF NOT EXISTS and the plan
 * seeds use ON DUPLICATE KEY UPDATE.
 */
async function main() {
  loadEnv();
  const settings = dbSettings();

  console.log(`→ Connecting to MySQL at ${settings.host}:${settings.port} as ${settings.user}`);
  const connection = await mysql.createConnection({
    host: settings.host,
    port: settings.port,
    user: settings.user,
    password: settings.password,
    multipleStatements: true,
  });

  await connection.query(
    `CREATE DATABASE IF NOT EXISTS \`${settings.database}\`
       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
  );
  console.log(`✓ Database \`${settings.database}\` is ready`);

  await connection.changeUser({ database: settings.database });

  const schemaPath = resolve(process.cwd(), "scripts/sql/schema.sql");
  const schema = readFileSync(schemaPath, "utf8");
  await connection.query(schema);
  console.log("✓ Schema applied");

  const [tables] = await connection.query<mysql.RowDataPacket[]>("SHOW TABLES");
  console.log(`✓ ${tables.length} tables present`);
}

main()
  .catch((error) => {
    console.error("✗ Database setup failed");
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  })
  .finally(() => {
    // The connection closes when the process exits; explicit close keeps it tidy.
    setTimeout(() => process.exit(0), 50);
  });
