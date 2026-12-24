import { NextResponse } from "next/server";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { CREDIT_COSTS } from "@/lib/plans";
import { firstIssue, seoAuditSchema } from "@/lib/schemas";
import { auditUrl } from "@/lib/seo";
import { logToolRun } from "@/lib/tools";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Real on-page SEO audit.
 *
 * The credit preflight runs before the fetch. Credits are only written after a
 * successful audit, so a failed or blocked URL is never charged.
 */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json(
      { error: "invalid_json", message: "Request body must be JSON." },
      { status: 400 },
    );
  }

  const parsed = seoAuditSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "invalid_url", message: firstIssue(parsed.error) },
      { status: 400 },
    );
  }

  const cost = CREDIT_COSTS.seo_audit;
  const preflight = checkCredits(ctx, cost);
  if (!preflight.ok) {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `This audit needs ${cost} credits but only ${preflight.remaining ?? 0} are left this month. Upgrade your plan to continue.`,
        required: cost,
        remaining: preflight.remaining,
        limit: preflight.limit,
      },
      { status: 402 },
    );
  }

  try {
    const audit = await auditUrl(parsed.data.url);
    const charge = await consumeCredits(ctx, {
      action: "seo_audit",
      metadata: { url: audit.finalUrl, score: audit.score },
    });

    const host = new URL(audit.finalUrl).hostname;
    await logToolRun(ctx, {
      tool: "seo_audit",
      status: "success",
      title: `SEO audit — ${host}`,
      input: { url: audit.url },
      result: { score: audit.score, grade: audit.grade, finalUrl: audit.finalUrl },
      creditsUsed: charge.charged ? cost : 0,
    });

    return NextResponse.json({
      audit,
      demo: ctx.demo,
      credits: { charged: charge.charged, cost, remaining: charge.remaining, limit: charge.limit },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "The audit could not be completed.";

    await logToolRun(ctx, {
      tool: "seo_audit",
      status: "failed",
      title: `SEO audit failed — ${parsed.data.url}`,
      input: { url: parsed.data.url },
      result: { error: message },
      creditsUsed: 0,
    });

    return NextResponse.json({ error: "audit_failed", message }, { status: 422 });
  }
}
