import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { RowDataPacket } from "mysql2";
import { Markdown } from "@/components/docs/markdown";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shared page", robots: { index: false } };

/** A document its owner chose to share with anyone who has the link. */
export default async function SharedDoc(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  if (!isDbConfigured() || token.length !== 36) notFound();
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT title, content FROM docs WHERE share_token = ? LIMIT 1", [token]);
  if (!rows.length) notFound();
  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-10">
      <article className="mx-auto max-w-3xl rounded-2xl border border-black/[0.07] bg-white p-6 sm:p-10">
        <h1 className="mb-6 font-display text-3xl font-semibold text-[#1f2a47]">{rows[0].title}</h1>
        <Markdown source={rows[0].content} />
      </article>
    </main>
  );
}
