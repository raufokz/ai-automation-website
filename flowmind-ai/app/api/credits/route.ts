import { NextResponse } from "next/server";
import { getCreditBalance } from "@/lib/credits";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/** Current month credit balance for the active workspace. */
export async function GET() {
  const ctx = await getWorkspaceContext();
  const balance = getCreditBalance(ctx);
  return NextResponse.json({
    ...balance,
    plan: ctx.workspace.planId,
    demo: ctx.demo,
  });
}
