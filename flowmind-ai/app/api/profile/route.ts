import { NextResponse } from "next/server";
import { firstIssue, profilePatchSchema } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/**
 * Update the signed-in user's display name.
 *
 * Writes to the canonical `users` row and mirrors the change onto the current
 * workspace's `members` row so the team list stays in sync. Email changes are
 * intentionally out of scope here.
 */
export async function PATCH(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = profilePatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_profile", message: firstIssue(parsed.error) }, { status: 400 });
  }

  if (ctx.demo) {
    return NextResponse.json({ user: { ...ctx.user, name: parsed.data.name }, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { error: userError } = await db
    .from("users")
    .update({ name: parsed.data.name })
    .eq("id", ctx.user.id);
  if (userError) {
    return NextResponse.json({ error: "update_failed", message: userError.message }, { status: 500 });
  }

  await db
    .from("members")
    .update({ full_name: parsed.data.name })
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", ctx.user.id);

  return NextResponse.json({ user: { ...ctx.user, name: parsed.data.name } });
}
