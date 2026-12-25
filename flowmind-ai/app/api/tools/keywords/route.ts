import { NextResponse } from "next/server";
import { fail } from "@/lib/api/guard";
import { rateLimited } from "@/lib/rate-limit";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODIFIERS = ["", "how to", "what is", "best", "free", "for", "vs", "near me"];

/**
 * Keyword ideas from Google's autocomplete: the phrases people really type.
 * Free and key-less. It gives ideas, not search volumes.
 */
export async function GET(request: Request) {
  const ctx = await getWorkspaceContext();
  const query = new URL(request.url).searchParams;
  const seed = (query.get("q") ?? "").trim().slice(0, 80);
  const country = /^[a-z]{2}$/.test(query.get("gl") ?? "") ? query.get("gl")! : "us";
  const language = /^[a-z]{2}$/.test(query.get("hl") ?? "") ? query.get("hl")! : "en";
  if (seed.length < 2) return fail("Type a topic, for example: email marketing.");
  if (rateLimited(`keywords:${ctx.workspace.id}`, 15, 60)) return fail("Please wait a moment.", 429, "rate_limited");

  const groups = await Promise.all(
    MODIFIERS.map(async (modifier) => {
      const phrase = modifier === "for" || modifier === "vs" || modifier === "near me" ? `${seed} ${modifier}` : `${modifier} ${seed}`.trim();
      const url = `https://suggestqueries.google.com/complete/search?${new URLSearchParams({ client: "firefox", q: phrase, hl: language, gl: country })}`;
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
        if (!response.ok) return { modifier, keywords: [] as string[] };
        const charset = /charset=([^;]+)/i.exec(response.headers.get("content-type") ?? "")?.[1] ?? "utf-8";
        const data = JSON.parse(new TextDecoder(charset).decode(await response.arrayBuffer()));
        return { modifier, keywords: (data[1] as string[]).slice(0, 10) };
      } catch {
        return { modifier, keywords: [] as string[] };
      }
    }),
  );

  const seen = new Set<string>();
  const result = groups
    .map((group) => ({
      label: group.modifier || "popular",
      keywords: group.keywords.filter((word) => !seen.has(word) && Boolean(seen.add(word))),
    }))
    .filter((group) => group.keywords.length);
  if (!result.length) return fail("No suggestions came back. Try a broader topic.", 502, "no_results");
  return NextResponse.json({ groups: result });
}
