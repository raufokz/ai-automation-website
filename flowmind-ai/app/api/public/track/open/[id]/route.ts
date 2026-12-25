import type { ResultSetHeader } from "mysql2";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

/** Counts the first open of a campaign email. */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  if (isDbConfigured() && id.length <= 36) {
    try {
      await ensureSchema();
      const pool = requirePool();
      const [first] = await pool.query<ResultSetHeader>(
        "UPDATE email_sends SET opened_at = UTC_TIMESTAMP() WHERE id = ? AND opened_at IS NULL",
        [id],
      );
      if (first.affectedRows) {
        await pool.query(
          "UPDATE campaigns SET opens = opens + 1 WHERE id = (SELECT campaign_id FROM email_sends WHERE id = ?)",
          [id],
        );
      }
    } catch {
      // Tracking must never break the email.
    }
  }
  return new Response(PIXEL, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store" } });
}
