import { NextResponse } from "next/server";
import { fail } from "@/lib/api/guard";
import { assertPublicUrl } from "@/lib/net-guard";
import { rateLimited } from "@/lib/rate-limit";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

/** Google PageSpeed Insights: speed, SEO and accessibility scores of one page. */
export async function GET(request: Request) {
  const ctx = await getWorkspaceContext();
  const target = (new URL(request.url).searchParams.get("url") ?? "").trim();
  let url: URL;
  try {
    url = await assertPublicUrl(/^https?:\/\//i.test(target) ? target : `https://${target}`);
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Enter a valid URL.");
  }
  if (rateLimited(`pagespeed:${ctx.workspace.id}`, 6, 60)) return fail("Please wait a moment.", 429, "rate_limited");

  const params = new URLSearchParams({ url: url.toString(), strategy: "mobile" });
  for (const category of ["performance", "seo", "accessibility", "best-practices"]) params.append("category", category);
  const key = process.env.PAGESPEED_API_KEY?.trim();
  if (key) params.set("key", key);

  const response = await fetch(`https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params}`, {
    signal: AbortSignal.timeout(85_000),
  }).catch(() => null);
  const data: any = await response?.json().catch(() => null);
  if (!response?.ok) {
    // Google's shared key-less allowance is normally used up.
    if (response?.status === 429 && !key) {
      return fail("Page speed tests need a free Google API key: add PAGESPEED_API_KEY to the environment.", 503, "key_needed");
    }
    return fail(`${data?.error?.message ?? "Google could not test this page."}`.slice(0, 300), 502, "pagespeed_failed");
  }

  const lighthouse = data.lighthouseResult;
  const audit = (id: string) => lighthouse?.audits?.[id]?.displayValue ?? null;
  return NextResponse.json({
    url: url.toString(),
    scores: Object.values(lighthouse?.categories ?? {}).map((category: any) => ({
      name: category.title,
      score: Math.round((category.score ?? 0) * 100),
    })),
    metrics: [
      ["First contentful paint", audit("first-contentful-paint")],
      ["Largest contentful paint", audit("largest-contentful-paint")],
      ["Total blocking time", audit("total-blocking-time")],
      ["Layout shift", audit("cumulative-layout-shift")],
    ].filter((item) => item[1]),
    fixes: Object.values(lighthouse?.audits ?? {})
      .filter((item: any) => item.score !== null && item.score < 0.9 && item.scoreDisplayMode !== "informative")
      .sort((a: any, b: any) => a.score - b.score)
      .slice(0, 8)
      .map((item: any) => item.title),
  });
}
