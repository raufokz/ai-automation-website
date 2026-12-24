import "server-only";

import type { RowDataPacket } from "mysql2";
import { requirePool } from "./db/pool";

/** The Stripe customer behind a workspace's live subscription, if it has one. */
export async function liveStripeCustomer(workspaceId: string): Promise<string | null> {
  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT stripe_customer_id FROM subscriptions
      WHERE workspace_id = ? AND status IN ('active', 'trialing', 'past_due')
        AND stripe_customer_id IS NOT NULL
      ORDER BY created_at DESC LIMIT 1`,
    [workspaceId],
  );
  return rows.length ? String(rows[0].stripe_customer_id) : null;
}

/** Stripe's hosted page for changing plan, cards, invoices and cancelling. */
export async function createPortalSession(customerId: string) {
  const secret = process.env.STRIPE_SECRET_KEY;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (!secret || !appUrl) {
    return { ok: false as const, status: 501, message: "Add STRIPE_SECRET_KEY and NEXT_PUBLIC_APP_URL to manage billing." };
  }

  const response = await fetch("https://api.stripe.com/v1/billing_portal/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ customer: customerId, return_url: `${appUrl}/dashboard/billing` }),
  });
  const json: any = await response.json().catch(() => null);
  if (!response.ok || !json?.url) {
    return { ok: false as const, status: 502, message: json?.error?.message ?? `Stripe returned ${response.status}.` };
  }
  return { ok: true as const, url: String(json.url) };
}
