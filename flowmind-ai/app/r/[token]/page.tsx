import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shared recording", robots: { index: false } };

export default async function SharedRecording(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  if (!isDbConfigured() || token.length !== 36) notFound();
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT title FROM recordings WHERE share_token = ? AND complete = 1 LIMIT 1", [token]);
  if (!rows.length) notFound();
  return (
    <main className="min-h-screen bg-[#0f1420] px-4 py-10 text-white">
      <div className="mx-auto max-w-4xl">
        <h1 className="mb-4 text-lg font-semibold">{rows[0].title}</h1>
        <video controls playsInline preload="metadata" className="w-full rounded-2xl bg-black" src={`/api/public/recordings/${token}`} />
      </div>
    </main>
  );
}
