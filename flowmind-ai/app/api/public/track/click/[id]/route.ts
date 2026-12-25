import { NextResponse } from "next/server";
import type { ResultSetHeader } from "mysql2";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { validLink } from "@/lib/tracking";

export const dynamic = "force-dynamic";

/** Counts the first click of a campaign email, then forwards to the real link. */
export async function GET(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const query = new URL(request.url).searchParams;
  const target = query.get("u") ?? "";
  if (id.length > 36 || !/^https?:\/\//i.test(target) || !validLink(id, target, query.get("s") ?? "")) {
    return new Response("This link is not valid.", { status: 400 });
  }

  if (isDbConfigured()) {
    try {
      await ensureSchema();
      const pool = requirePool();
      const [first] = await pool.query<ResultSetHeader>(
        "UPDATE email_sends SET clicked_at = UTC_TIMESTAMP() WHERE id = ? AND clicked_at IS NULL",
        [id],
      );
      if (first.affectedRows) {
        await pool.query(
          "UPDATE campaigns SET clicks = clicks + 1 WHERE id = (SELECT campaign_id FROM email_sends WHERE id = ?)",
          [id],
        );
      }
    } catch {
      // Still take the reader where they asked to go.
    }
  }
  return NextResponse.redirect(target, 302);
}
