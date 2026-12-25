import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Image generation with Cloudflare Workers AI (free daily allowance) when it is
 * configured. Otherwise the browser is told to use Pollinations, which needs no
 * account.
 */
export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = z.object({ prompt: z.string().trim().min(3).max(1_500) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Describe the image in a few words.");

  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !token) return NextResponse.json({ provider: "pollinations" });
  if (rateLimited(`image:${ctx.workspace.id}`, 30, 3600)) return fail("Image limit reached for this hour.", 429, "rate_limited");

  const result = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/black-forest-labs/flux-1-schnell`, {
    method: "POST",
    signal: AbortSignal.timeout(55_000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ prompt: parsed.data.prompt, steps: 4 }),
  }).catch(() => null);
  const json: any = await result?.json().catch(() => null);
  if (!result?.ok || !json?.result?.image) {
    return fail(json?.errors?.[0]?.message ?? "Cloudflare could not create the image.", 502, "image_failed");
  }
  return NextResponse.json({ provider: "cloudflare", image: `data:image/jpeg;base64,${json.result.image}` });
}
