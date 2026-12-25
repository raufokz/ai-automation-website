import { NextResponse } from "next/server";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import { z } from "zod";
import { fail } from "@/lib/api/guard";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import { requestOrigin } from "@/lib/request-origin";
import { mapSignRequest } from "@/lib/sign";
import { workspaceSender } from "@/lib/system-mail";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

/** The unguessable token is the only key, as with any e-signature link. */
async function find(token: string) {
  if (!isDbConfigured() || !/^[a-f0-9]{48}$/.test(token)) return null;
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT * FROM sign_requests WHERE token = ?", [token]);
  return rows[0] ? { ...mapSignRequest(rows[0]), workspaceId: String(rows[0].workspace_id) } : null;
}

export async function GET(_request: Request, props: Props) {
  const found = await find((await props.params).token);
  if (!found) return fail("This document is not available.", 404, "not_found");
  const { workspaceId: _hidden, ...document } = found;
  return NextResponse.json({ document }, { headers: { "Cache-Control": "no-store" } });
}

const schema = z.object({
  name: z.string().trim().min(2, "Type your full name.").max(160),
  agree: z.literal(true, { errorMap: () => ({ message: "Tick the box to agree." }) }),
  signature: z
    .string({ required_error: "Draw your signature." })
    .max(200_000, "The signature image is too large.")
    .regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/, "Draw your signature."),
});

export async function POST(request: Request, props: Props) {
  const { token } = await props.params;
  if (rateLimited(`sign:${callerIp(request)}`, 15, 600)) return fail("Please try again later.", 429, "rate_limited");
  const found = await find(token);
  if (!found) return fail("This document is not available.", 404, "not_found");
  const body = (await request.json().catch(() => null)) as { decline?: unknown } | null;
  const declined = body?.decline === true;

  const pool = requirePool();
  let result: ResultSetHeader;
  // "AND status = 'sent'" makes a document answerable exactly once.
  if (declined) {
    [result] = await pool.query<ResultSetHeader>("UPDATE sign_requests SET status = 'declined' WHERE token = ? AND status = 'sent'", [token]);
  } else {
    const parsed = schema.safeParse(body);
    if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Type your name, draw your signature and tick the box.");
    [result] = await pool.query<ResultSetHeader>(
      `UPDATE sign_requests SET status = 'signed', signed_name = ?, signature = ?, signed_at = UTC_TIMESTAMP(), signed_ip = ?, signed_agent = ?
        WHERE token = ? AND status = 'sent'`,
      [parsed.data.name, parsed.data.signature, callerIp(request).slice(0, 64), (request.headers.get("user-agent") ?? "").slice(0, 300), token],
    );
  }
  if (!result.affectedRows) return fail("This document has already been answered.", 409, "done");

  const sender = await workspaceSender(found.workspaceId);
  if (sender) {
    const link = `${requestOrigin(request)}/sign/${token}`;
    const outcome = declined ? "declined" : "signed";
    await sender.send({ to: found.senderEmail, subject: `${found.signerName} ${outcome}: ${found.title}`, text: `View the document:\n${link}` });
    if (!declined) {
      await sender.send({ to: found.signerEmail, toName: found.signerName, subject: `Your signed copy: ${found.title}`, text: `View or print your signed copy:\n${link}` });
    }
  }
  return NextResponse.json({ ok: true });
}
