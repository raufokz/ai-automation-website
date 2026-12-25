import "server-only";

import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { ensureSchema } from "./db/migrate";
import { requirePool } from "./db/pool";
import { NOTIFICATION_DEFAULTS, type NotificationKey } from "./notification-options";
import { workspaceSender } from "./system-mail";

export async function ownerEmails(workspaceId: string): Promise<string[]> {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT u.email FROM members m JOIN users u ON u.id = m.user_id
      WHERE m.workspace_id = ? AND m.role = 'owner' AND m.status = 'active' LIMIT 3`,
    [workspaceId],
  );
  return rows.map((row) => String(row.email));
}

export async function notificationPrefs(workspaceId: string): Promise<Record<NotificationKey, boolean>> {
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT pref, enabled FROM notification_prefs WHERE workspace_id = ?", [
    workspaceId,
  ]);
  const prefs: Record<string, boolean> = { ...NOTIFICATION_DEFAULTS };
  for (const row of rows) if (String(row.pref) in prefs) prefs[String(row.pref)] = Boolean(row.enabled);
  return prefs as Record<NotificationKey, boolean>;
}

/** Emails the owners when this notification is switched on. Never throws. */
export async function notifyOwners(workspaceId: string, key: NotificationKey, subject: string, text: string) {
  try {
    if (!(await notificationPrefs(workspaceId))[key]) return;
    const sender = await workspaceSender(workspaceId);
    if (!sender) return;
    for (const to of await ownerEmails(workspaceId)) await sender.send({ to, subject, text });
  } catch (error) {
    console.error("[notify]", error instanceof Error ? error.message : error);
  }
}

/** Sent by the cron worker on Mondays, once per workspace that switched it on. */
export async function sendWeeklyDigests(now = new Date()) {
  if (now.getUTCDay() !== 1) return 0;
  await ensureSchema();
  const pool = requirePool();
  const [due] = await pool.query<RowDataPacket[]>(
    `SELECT workspace_id FROM notification_prefs
      WHERE pref = 'weekly_digest' AND enabled = 1 AND (sent_at IS NULL OR sent_at < UTC_TIMESTAMP() - INTERVAL 6 DAY) LIMIT 20`,
  );
  let sent = 0;
  for (const row of due) {
    const id = String(row.workspace_id);
    // Claim first, so overlapping cron calls cannot send twice.
    const [claim] = await pool.query<ResultSetHeader>(
      `UPDATE notification_prefs SET sent_at = UTC_TIMESTAMP()
        WHERE workspace_id = ? AND pref = 'weekly_digest' AND (sent_at IS NULL OR sent_at < UTC_TIMESTAMP() - INTERVAL 6 DAY)`,
      [id],
    );
    if (!claim.affectedRows) continue;
    const since = "UTC_TIMESTAMP() - INTERVAL 7 DAY";
    const count = async (sql: string) => Number((await pool.query<RowDataPacket[]>(sql, [id]))[0][0]?.n ?? 0);
    const lines = [
      `Workflow runs: ${await count(`SELECT COUNT(*) AS n FROM workflow_runs WHERE workspace_id = ? AND started_at >= ${since}`)}`,
      `Credits used: ${await count(`SELECT COALESCE(SUM(-amount), 0) AS n FROM credits_ledger WHERE workspace_id = ? AND amount < 0 AND created_at >= ${since}`)}`,
      `Chatbot replies: ${await count(`SELECT COUNT(*) AS n FROM messages WHERE workspace_id = ? AND role = 'assistant' AND created_at >= ${since}`)}`,
      `Emails sent: ${await count(`SELECT COUNT(*) AS n FROM email_sends WHERE workspace_id = ? AND status = 'sent' AND sent_at >= ${since}`)}`,
      `New contacts: ${await count(`SELECT COUNT(*) AS n FROM contacts WHERE workspace_id = ? AND created_at >= ${since}`)}`,
    ];
    await notifyOwners(id, "weekly_digest", "Your week in AI Automation", `The last 7 days:\n\n${lines.join("\n")}`);
    sent += 1;
  }
  return sent;
}
