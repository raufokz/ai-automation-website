import { createHmac, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createDbAdminClient } from "@/lib/db/client";

export const dynamic = "force-dynamic";

/**
 * Stripe webhook.
 *
 * Verifies the `stripe-signature` header against STRIPE_WEBHOOK_SECRET, then
 * keeps `subscriptions` in sync. Uses the admin DB client because Stripe has
 * no user session. Configure the endpoint in Stripe as `/api/billing/webhook`
 * and subscribe to checkout + subscription events.
 */
export async function POST(request: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "webhook_not_configured" }, { status: 503 });
  }

  const payload = await request.text();
  const signature = request.headers.get("stripe-signature") ?? "";
  if (!verifyStripeSignature(payload, signature, secret)) {
    return NextResponse.json({ error: "invalid_signature" }, { status: 400 });
  }

  let event: any;
  try {
    event = JSON.parse(payload);
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const db = createDbAdminClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable" }, { status: 503 });
  }

  try {
    if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const workspaceId: string | undefined = session.metadata?.workspace_id ?? session.client_reference_id;
      const planSlug: string | undefined = session.metadata?.plan_id;
      if (workspaceId && planSlug) {
        const { data: plan } = await db.from("plans").select("id").eq("slug", planSlug).maybeSingle();
        if (plan) {
          await db.from("subscriptions").insert({
            workspace_id: workspaceId,
            plan_id: plan.id,
            status: "active",
            stripe_customer_id: session.customer ?? null,
            stripe_subscription_id: session.subscription ?? null,
          });
        }
      }
    }

    if (event.type === "customer.subscription.updated" || event.type === "customer.subscription.deleted") {
      const subscription = event.data.object;
      const status = event.type === "customer.subscription.deleted" ? "canceled" : subscription.status;
      // A plan switched in the customer portal shows up as a different price.
      const priceId = subscription.items?.data?.[0]?.price?.id;
      const slug = priceId
        ? [
            ["pro", process.env.STRIPE_PRICE_PRO],
            ["business", process.env.STRIPE_PRICE_BUSINESS],
          ].find(([, price]) => price === priceId)?.[0]
        : undefined;
      const { data: plan } = slug ? await db.from("plans").select("id").eq("slug", slug).maybeSingle() : { data: null };
      await db
        .from("subscriptions")
        .update({
          ...(plan ? { plan_id: plan.id } : {}),
          status,
          current_period_end: subscription.current_period_end
            ? new Date(subscription.current_period_end * 1000).toISOString()
            : null,
        })
        .eq("stripe_subscription_id", subscription.id);
    }
  } catch (error) {
    return NextResponse.json(
      { error: "webhook_failed", message: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 },
    );
  }

  return NextResponse.json({ received: true });
}

/** Stripe signs `timestamp.payload` with HMAC-SHA256. */
function verifyStripeSignature(payload: string, header: string, secret: string) {
  const parts = header.split(",").reduce<Record<string, string>>((acc, part) => {
    const [key, value] = part.split("=");
    if (key && value) acc[key.trim()] = value.trim();
    return acc;
  }, {});

  const timestamp = parts.t;
  const provided = parts.v1;
  if (!timestamp || !provided) return false;

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > 300) return false;

  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}
