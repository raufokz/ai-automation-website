"use strict";

/**
 * Creates any missing tables and refreshes the plan list before a release goes
 * live. schema.sql only uses CREATE TABLE IF NOT EXISTS and an upsert of the
 * plans, so running it again changes no customer data. It seeds no accounts.
 *
 *   node apply-schema.js <path to app/.env>
 */

const fs = require("node:fs");
const path = require("node:path");
const mysql = require("mysql2/promise");
const { loadEnvFile } = require("./env-file");

async function main() {
  loadEnvFile(path.resolve(process.argv[2] || path.join(__dirname, "../../.env")));
  const connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || "127.0.0.1",
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    database: process.env.MYSQL_DATABASE,
    multipleStatements: true,
  });
  try {
    await connection.query(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));
    const [tables] = await connection.query("SHOW TABLES");
    console.log(`Database ready: ${tables.length} tables.`);
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(`Database setup failed: ${error.message}`);
  process.exit(1);
});
