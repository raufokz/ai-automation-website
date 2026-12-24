import { NextResponse } from "next/server";
import { firstIssue, workspacePatchSchema } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";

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
