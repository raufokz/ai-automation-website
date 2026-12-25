import "server-only";

import type { RowDataPacket } from "mysql2";
import { isDbConfigured } from "./config";
import { requirePool } from "./pool";

/**
 * Tables and columns added after the first release.
 *
 * `scripts/sql/schema.sql` is imported once by hand, so anything newer is
 * created here the first time the running app needs the database. Every step is
 * additive and safe to repeat.
 */

const OPTIONS = "ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci";
const WORKSPACE_FK = (table: string) =>
  `CONSTRAINT ${table}_workspace_fk FOREIGN KEY (workspace_id) REFERENCES workspaces (id) ON DELETE CASCADE`;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS projects (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    name VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    color VARCHAR(16) NOT NULL DEFAULT '#6366f1',
    status VARCHAR(16) NOT NULL DEFAULT 'active',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY projects_workspace_idx (workspace_id, created_at),
    ${WORKSPACE_FK("projects")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS tasks (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    project_id CHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'todo',
    priority VARCHAR(8) NOT NULL DEFAULT 'medium',
    assignee_id CHAR(36) NULL,
    start_date DATE NULL,
    due_date DATE NULL,
    estimate_hours DECIMAL(8, 2) NOT NULL DEFAULT 0,
    spent_hours DECIMAL(8, 2) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY tasks_project_idx (project_id),
    ${WORKSPACE_FK("tasks")},
    CONSTRAINT tasks_project_fk FOREIGN KEY (project_id) REFERENCES projects (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS docs (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    parent_id CHAR(36) NULL,
    title VARCHAR(255) NOT NULL DEFAULT 'Untitled',
    content LONGTEXT NOT NULL,
    share_token CHAR(36) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    KEY docs_workspace_idx (workspace_id, updated_at),
    UNIQUE KEY docs_share_unique (share_token),
    ${WORKSPACE_FK("docs")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS booking_pages (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    duration_minutes INT NOT NULL DEFAULT 30,
    buffer_minutes INT NOT NULL DEFAULT 0,
    notice_hours INT NOT NULL DEFAULT 4,
    days_ahead INT NOT NULL DEFAULT 30,
    location VARCHAR(255) NOT NULL DEFAULT '',
    timezone VARCHAR(64) NOT NULL DEFAULT 'UTC',
    availability TEXT NOT NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY booking_pages_slug_unique (slug),
    ${WORKSPACE_FK("booking_pages")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS bookings (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    page_id CHAR(36) NOT NULL,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(255) NOT NULL,
    notes TEXT NOT NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'confirmed',
    cancel_token CHAR(36) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY bookings_workspace_start_idx (workspace_id, starts_at),
    UNIQUE KEY bookings_token_unique (cancel_token),
    ${WORKSPACE_FK("bookings")},
    CONSTRAINT bookings_page_fk FOREIGN KEY (page_id) REFERENCES booking_pages (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS recordings (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    title VARCHAR(255) NOT NULL,
    mime VARCHAR(80) NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0,
    duration_seconds INT NOT NULL DEFAULT 0,
    share_token CHAR(36) NOT NULL,
    complete TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY recordings_share_unique (share_token),
    KEY recordings_workspace_idx (workspace_id, created_at),
    ${WORKSPACE_FK("recordings")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS recording_chunks (
    recording_id CHAR(36) NOT NULL,
    seq INT NOT NULL,
    data MEDIUMBLOB NOT NULL,
    PRIMARY KEY (recording_id, seq),
    CONSTRAINT recording_chunks_fk FOREIGN KEY (recording_id) REFERENCES recordings (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS chat_channels (
    chatbot_id CHAR(36) NOT NULL,
    kind VARCHAR(16) NOT NULL,
    workspace_id CHAR(36) NOT NULL,
    token TEXT NOT NULL,
    secret VARCHAR(64) NOT NULL,
    username VARCHAR(64) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (chatbot_id, kind),
    ${WORKSPACE_FK("chat_channels")},
    CONSTRAINT chat_channels_chatbot_fk FOREIGN KEY (chatbot_id) REFERENCES chatbots (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS workflow_jobs (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    workflow_id CHAR(36) NOT NULL,
    resume_at DATETIME NOT NULL,
    state LONGTEXT NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'waiting',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY workflow_jobs_due_idx (status, resume_at),
    ${WORKSPACE_FK("workflow_jobs")},
    CONSTRAINT workflow_jobs_workflow_fk FOREIGN KEY (workflow_id) REFERENCES workflows (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS chat_threads (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    user_id CHAR(36) NOT NULL,
    title VARCHAR(160) NOT NULL,
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY chat_threads_user_idx (workspace_id, user_id, updated_at),
    ${WORKSPACE_FK("chat_threads")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS chat_turns (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    thread_id CHAR(36) NOT NULL,
    role VARCHAR(10) NOT NULL,
    content MEDIUMTEXT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY chat_turns_thread_idx (thread_id, created_at),
    ${WORKSPACE_FK("chat_turns")},
    CONSTRAINT chat_turns_thread_fk FOREIGN KEY (thread_id) REFERENCES chat_threads (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS forms (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    fields LONGTEXT NOT NULL,
    thanks VARCHAR(500) NOT NULL,
    add_to_crm TINYINT(1) NOT NULL DEFAULT 1,
    notify TINYINT(1) NOT NULL DEFAULT 1,
    workflow_id CHAR(36) NULL,
    active TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY forms_slug_unique (slug),
    KEY forms_workspace_idx (workspace_id, created_at),
    ${WORKSPACE_FK("forms")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS form_responses (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    form_id CHAR(36) NOT NULL,
    data LONGTEXT NOT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY form_responses_form_idx (form_id, created_at),
    ${WORKSPACE_FK("form_responses")},
    CONSTRAINT form_responses_form_fk FOREIGN KEY (form_id) REFERENCES forms (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS data_tables (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    name VARCHAR(120) NOT NULL,
    columns_json LONGTEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY data_tables_workspace_idx (workspace_id, created_at),
    ${WORKSPACE_FK("data_tables")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS data_rows (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    table_id CHAR(36) NOT NULL,
    cells LONGTEXT NOT NULL,
    position BIGINT NOT NULL,
    KEY data_rows_table_idx (table_id, position),
    ${WORKSPACE_FK("data_rows")},
    CONSTRAINT data_rows_table_fk FOREIGN KEY (table_id) REFERENCES data_tables (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS sites (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    name VARCHAR(120) NOT NULL,
    domain VARCHAR(190) NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY sites_workspace_idx (workspace_id, created_at),
    ${WORKSPACE_FK("sites")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS page_views (
    id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    site_id CHAR(36) NOT NULL,
    path VARCHAR(400) NOT NULL,
    referrer VARCHAR(190) NOT NULL DEFAULT '',
    visitor CHAR(32) NOT NULL,
    device VARCHAR(8) NOT NULL,
    event VARCHAR(80) NOT NULL DEFAULT '',
    created_at DATETIME NOT NULL,
    KEY page_views_site_idx (site_id, created_at),
    ${WORKSPACE_FK("page_views")},
    CONSTRAINT page_views_site_fk FOREIGN KEY (site_id) REFERENCES sites (id) ON DELETE CASCADE
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS sign_requests (
    id CHAR(36) NOT NULL PRIMARY KEY,
    workspace_id CHAR(36) NOT NULL,
    title VARCHAR(200) NOT NULL,
    body MEDIUMTEXT NOT NULL,
    body_hash CHAR(64) NOT NULL,
    sender_name VARCHAR(160) NOT NULL,
    sender_email VARCHAR(255) NOT NULL,
    signer_name VARCHAR(160) NOT NULL,
    signer_email VARCHAR(255) NOT NULL,
    token CHAR(48) NOT NULL,
    status VARCHAR(10) NOT NULL DEFAULT 'sent',
    signed_name VARCHAR(160) NULL,
    signature MEDIUMTEXT NULL,
    signed_at DATETIME NULL,
    signed_ip VARCHAR(64) NULL,
    signed_agent VARCHAR(300) NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY sign_requests_token_unique (token),
    KEY sign_requests_workspace_idx (workspace_id, created_at),
    ${WORKSPACE_FK("sign_requests")}
  ) ${OPTIONS}`,
  `CREATE TABLE IF NOT EXISTS notification_prefs (
    workspace_id CHAR(36) NOT NULL,
    pref VARCHAR(32) NOT NULL,
    enabled TINYINT(1) NOT NULL,
    sent_at DATETIME NULL,
    PRIMARY KEY (workspace_id, pref),
    ${WORKSPACE_FK("notification_prefs")}
  ) ${OPTIONS}`,
];

const COLUMNS: [table: string, column: string, definition: string][] = [
  ["conversations", "handoff", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["conversations", "visitor_email", "VARCHAR(255) NOT NULL DEFAULT ''"],
  ["conversations", "external_id", "VARCHAR(64) NULL"],
  ["messages", "sender", "VARCHAR(16) NOT NULL DEFAULT ''"],
  ["email_sends", "opened_at", "DATETIME NULL"],
  ["email_sends", "clicked_at", "DATETIME NULL"],
];

type SchemaGlobal = typeof globalThis & { __aiAutomationSchema?: Promise<void> };

async function migrate() {
  const pool = requirePool();
  for (const sql of TABLES) await pool.query(sql);

  const [existing] = await pool.query<RowDataPacket[]>(
    `SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE()`,
  );
  const have = new Set(existing.map((row) => `${String(row.t).toLowerCase()}.${String(row.c).toLowerCase()}`));
  for (const [table, column, definition] of COLUMNS) {
    if (!have.has(`${table}.${column}`)) await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

/** Run once per process. A failure is logged and retried on the next request. */
export function ensureSchema(): Promise<void> {
  if (!isDbConfigured()) return Promise.resolve();
  const g = globalThis as SchemaGlobal;
  if (!g.__aiAutomationSchema) {
    g.__aiAutomationSchema = migrate().catch((error) => {
      g.__aiAutomationSchema = undefined;
      console.error("[migrate] could not update the database:", error instanceof Error ? error.message : error);
    });
  }
  return g.__aiAutomationSchema;
}
