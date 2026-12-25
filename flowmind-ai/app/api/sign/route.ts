import { createHash, randomBytes, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { rateLimited } from "@/lib/rate-limit";
import { requestOrigin } from "@/lib/request-origin";
import { workspaceSender } from "@/lib/system-mail";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT id, title, signer_name, signer_email, status, token, signed_at, created_at FROM sign_requests
      WHERE workspace_id = ? ORDER BY created_at DESC LIMIT 200`,
    [ctx.workspace.id],
  );
  return NextResponse.json({
    requests: rows.map((row) => ({
      id: row.id,
      title: row.title,
      signerName: row.signer_name,
      signerEmail: row.signer_email,
      status: row.status,
      path: `/sign/${row.token}`,
    })),
  });
}

const schema = z.object({
  title: z.string().trim().min(2, "Give the document a title.").max(200),
  body: z.string().trim().min(20, "Write or paste the document text.").max(60_000),
  signerName: z.string().trim().min(2, "Enter the signer's name.").max(160),
  signerEmail: z.string().trim().toLowerCase().email("Enter the signer's email.").max(255),
});

export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  // Each request emails an outside address from the workspace's own sender.
  if (rateLimited(`sign-send:${ctx.workspace.id}`, 20, 3600)) return fail("Too many documents this hour.", 429, "rate_limited");

  const doc = parsed.data;
  const token = randomBytes(24).toString("hex");
  await requirePool().query(
    `INSERT INTO sign_requests (id, workspace_id, title, body, body_hash, sender_name, sender_email, signer_name, signer_email, token)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      randomUUID(),
      ctx.workspace.id,
      doc.title,
      doc.body,
      createHash("sha256").update(doc.body).digest("hex"),
      ctx.user.name || ctx.workspace.name,
      ctx.user.email,
      doc.signerName,
      doc.signerEmail,
      token,
    ],
  );
  const path = `/sign/${token}`;
  const sender = await workspaceSender(ctx.workspace.id);
  const sent = sender
    ? await sender.send({
        to: doc.signerEmail,
        toName: doc.signerName,
        subject: `Please sign: ${doc.title}`,
        text: `Hi ${doc.signerName},\n\n${ctx.user.name || ctx.workspace.name} asks you to read and sign "${doc.title}".\n\n${requestOrigin(request)}${path}`,
      })
    : null;
  return NextResponse.json({ path, emailed: Boolean(sent?.ok) }, { status: 201 });
}
