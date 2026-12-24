import { NextResponse } from "next/server";
import { createPortalSession, liveStripeCustomer } from "@/lib/stripe";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST() {
  const ctx = await getWorkspaceContext();
  if (ctx.role === "member") {
    return NextResponse.json({ message: "Only owners and admins can manage billing." }, { status: 403 });
  }
  if (ctx.demo) return NextResponse.json({ message: "The demo workspace has no subscription." }, { status: 501 });

  const customer = await liveStripeCustomer(ctx.workspace.id);
  if (!customer) {
    return NextResponse.json({ message: "This workspace has no Stripe subscription yet." }, { status: 404 });
  }
  const session = await createPortalSession(customer);
  if (!session.ok) return NextResponse.json({ message: session.message }, { status: session.status });
  return NextResponse.json({ url: session.url });
}
