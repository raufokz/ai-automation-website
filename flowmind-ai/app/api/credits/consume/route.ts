import { NextResponse } from "next/server";
import { consumeCredits } from "@/lib/credits";
import { firstIssue, creditConsumeSchema } from "@/lib/schemas";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Metered-credit endpoint used by chatbot, agent and other AI features.
 * Returns 402 with `{ error: "credits_exhausted", required, remaining }` before
 * any AI work is attempted.
 */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = creditConsumeSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const result = await consumeCredits(ctx, {
    action: parsed.data.action,
    units: parsed.data.units,
    metadata: parsed.data.metadata,
  });

  if (!result.ok && result.reason === "credits_exhausted") {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `This action needs ${result.required} credits and only ${result.remaining ?? 0} remain.`,
        required: result.required,
        remaining: result.remaining,
      },
      { status: 402 },
    );
  }

  if (!result.ok) {
    return NextResponse.json(
      { error: "ledger_error", message: result.message ?? "Credit usage could not be recorded." },
      { status: 500 },
    );
  }

  return NextResponse.json({
    ok: true,
    charged: result.charged,
    credits: result.required,
    remaining: result.remaining,
    limit: result.limit,
    demo: ctx.demo,
  });
}
