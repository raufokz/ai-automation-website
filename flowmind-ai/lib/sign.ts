import "server-only";

import type { RowDataPacket } from "mysql2";

export function mapSignRequest(row: RowDataPacket) {
  return {
    id: String(row.id),
    title: String(row.title),
    body: String(row.body),
    bodyHash: String(row.body_hash),
    senderName: String(row.sender_name),
    senderEmail: String(row.sender_email),
    signerName: String(row.signer_name),
    signerEmail: String(row.signer_email),
    status: String(row.status) as "sent" | "signed" | "declined",
    signedName: row.signed_name ? String(row.signed_name) : null,
    signature: row.signature ? String(row.signature) : null,
    signedAt: row.signed_at ? `${String(row.signed_at).replace(" ", "T")}Z` : null,
    signedIp: row.signed_ip ? String(row.signed_ip) : null,
    signedAgent: row.signed_agent ? String(row.signed_agent) : null,
  };
}
