import { NextResponse } from "next/server";
import { PLANS } from "@/lib/plans";
import { checkoutSchema, firstIssue } from "@/lib/schemas";
import { createPortalSession, liveStripeCustomer } from "@/lib/stripe";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Create a Stripe Checkout session for the Pro or Business plan.
 *
 * Uses Stripe's REST API directly so the app does not need the SDK. Missing
 * configuration returns a readable 501 instead of a broken redirect. Demo mode
 * explains that billing is disabled.
 */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  if (ctx.role === "member") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can change the plan." }, { status: 403 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = checkoutSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_plan", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const plan = PLANS[parsed.data.planId];

  if (ctx.demo) {
    return NextResponse.json({
      demo: true,
      message:
        "Demo workspace: Stripe checkout is disabled. Add STRIPE_SECRET_KEY, STRIPE_PRICE_PRO, STRIPE_PRICE_BUSINESS and NEXT_PUBLIC_APP_URL to enable live upgrades.",
    });
  }

  // A second checkout would start a second subscription and bill twice, so an
  // existing subscriber changes plan in Stripe's portal instead.
  const customer = await liveStripeCustomer(ctx.workspace.id);
  if (customer) {
    const session = await createPortalSession(customer);
    if (!session.ok) return NextResponse.json({ error: "stripe_error", message: session.message }, { status: session.status });
    return NextResponse.json({ url: session.url });
  }

  const secret = process.env.STRIPE_SECRET_KEY;
  const priceId = plan.stripePriceEnv ? process.env[plan.stripePriceEnv] : undefined;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;

  const missing = [
    !secret && "STRIPE_SECRET_KEY",
    !priceId && plan.stripePriceEnv,
    !appUrl && "NEXT_PUBLIC_APP_URL",
  ].filter(Boolean);

  if (missing.length > 0) {
    return NextResponse.json(
      {
        error: "stripe_not_configured",
        message: `Stripe checkout is not ready. Add ${missing.join(", ")} to your environment.`,
      },
      { status: 501 },
    );
  }

  const body = new URLSearchParams();
  body.set("mode", "subscription");
  body.set("line_items[0][price]", priceId!);
  body.set("line_items[0][quantity]", "1");
  body.set("success_url", `${appUrl}/dashboard/billing?checkout=success`);
  body.set("cancel_url", `${appUrl}/dashboard/billing?checkout=cancelled`);
  body.set("client_reference_id", ctx.workspace.id);
  body.set("customer_email", ctx.user.email);
  body.set("allow_promotion_codes", "true");
  body.set("metadata[workspace_id]", ctx.workspace.id);
  body.set("metadata[plan_id]", plan.id);
  body.set("subscription_data[metadata][workspace_id]", ctx.workspace.id);
  body.set("subscription_data[metadata][plan_id]", plan.id);

  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  const jsonResponse: any = await response.json().catch(() => null);
  if (!response.ok || !jsonResponse?.url) {
    return NextResponse.json(
      {
        error: "stripe_error",
        message: jsonResponse?.error?.message ?? `Stripe returned ${response.status}.`,
      },
      { status: 502 },
    );
  }

  return NextResponse.json({ url: jsonResponse.url });
}
