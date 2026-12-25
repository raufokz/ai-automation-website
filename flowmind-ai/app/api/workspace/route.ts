import { NextResponse } from "next/server";
import { firstIssue, workspacePatchSchema } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext, listWorkspaces } from "@/lib/workspace";
import type { RowDataPacket } from "mysql2";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { selectWorkspace } from "@/lib/auth/workspace-cookie";
import { requirePool } from "@/lib/db/pool";
import { disconnectTelegram } from "@/lib/telegram";

export const dynamic = "force-dynamic";

/** Update workspace name or slug. Owners and admins only. */
export async function PATCH(request: Request) {
  const ctx = await getWorkspaceContext();

  if (ctx.role === "member") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can edit the workspace." }, { status: 403 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = workspacePatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_workspace", message: firstIssue(parsed.error) }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "empty_patch", message: "Nothing to update." }, { status: 400 });
  }

  if (ctx.demo) {
    return NextResponse.json({
      workspace: { ...ctx.workspace, ...parsed.data },
      demo: true,
    });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("workspaces")
    .update({ ...parsed.data, updated_at: new Date().toISOString() })
    .eq("id", ctx.workspace.id)
    .select("id, name, slug, created_at")
    .single();

  if (error) {
    const message = error.code === "23505" ? "That workspace URL is already taken." : error.message;
    return NextResponse.json({ error: "update_failed", message }, { status: error.code === "23505" ? 409 : 500 });
  }

  return NextResponse.json({
    workspace: {
      id: data.id,
      name: data.name,
      slug: data.slug,
      planId: ctx.workspace.planId,
      createdAt: data.created_at,
    },
  });
}

/**
 * Delete the current workspace and everything in it (the database cascades).
 * Owner only, the name has to be typed, and there must be another workspace to
 * land in.
 */
export async function DELETE(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  if (ctx.role !== "owner") return fail("Only the owner can delete a workspace.", 403, "forbidden");
  const body = (await request.json().catch(() => null)) as { confirm?: unknown } | null;
  if (body?.confirm !== ctx.workspace.name) return fail("Type the workspace name exactly to confirm.");

  const next = (await listWorkspaces(ctx.user.id)).find((item) => item.id !== ctx.workspace.id && !item.invited);
  if (!next) return fail("This is your only workspace. Create another one first, then delete this one.", 409, "last_workspace");

  const pool = requirePool();
  const [paid] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM subscriptions WHERE workspace_id = ? AND stripe_subscription_id IS NOT NULL
      AND status IN ('active', 'trialing', 'past_due') LIMIT 1`,
    [ctx.workspace.id],
  );
  if (paid.length) return fail("Cancel the paid plan under Billing first, so you are not charged again.", 409, "subscription_active");

  // Telegram keeps calling a webhook until it is told to stop.
  const [bots] = await pool.query<RowDataPacket[]>("SELECT chatbot_id FROM chat_channels WHERE workspace_id = ?", [ctx.workspace.id]);
  for (const bot of bots) await disconnectTelegram(String(bot.chatbot_id)).catch(() => {});

  await pool.query("DELETE FROM workspaces WHERE id = ?", [ctx.workspace.id]);
  await selectWorkspace(next.id);
  return NextResponse.json({ ok: true });
}
