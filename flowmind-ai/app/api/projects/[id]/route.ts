import { NextResponse } from "next/server";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { projectSchema } from "@/lib/projects";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const parsed = projectSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  await requirePool().query("UPDATE projects SET name = ?, description = ?, color = ? WHERE id = ? AND workspace_id = ?", [
    parsed.data.name,
    parsed.data.description,
    parsed.data.color,
    id,
    ctx.workspace.id,
  ]);
  return NextResponse.json({ ok: true });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params;
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  if (ctx.role === "member") return fail("Only owners and admins can delete projects.", 403, "forbidden");
  await requirePool().query("DELETE FROM projects WHERE id = ? AND workspace_id = ?", [id, ctx.workspace.id]);
  return NextResponse.json({ ok: true });
}
