import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const status = new URL(request.url).searchParams.get("status") === "resolved" ? "resolved" : "open";
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT c.id, c.handoff, c.visitor_email, c.visitor_label, c.channel, c.last_message_at, b.name AS bot,
            (SELECT content FROM messages m WHERE m.conversation_id = c.id ORDER BY m.created_at DESC, m.role = 'user' LIMIT 1) AS preview
       FROM conversations c JOIN chatbots b ON b.id = c.chatbot_id
      WHERE c.workspace_id = ? AND c.status = ?
      ORDER BY c.handoff DESC, c.last_message_at DESC LIMIT 100`,
    [ctx.workspace.id, status],
  );
  return NextResponse.json({
    conversations: rows.map((row) => ({
      id: row.id,
      bot: row.bot,
      handoff: Boolean(row.handoff),
      email: row.visitor_email,
      name: row.visitor_email || row.visitor_label,
      channel: row.channel,
      preview: String(row.preview ?? "").slice(0, 120),
      lastMessageAt: `${String(row.last_message_at).replace(" ", "T")}Z`,
    })),
  });
}
