import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { selectWorkspace } from "@/lib/auth/workspace-cookie";
import { isDbConfigured } from "@/lib/db/config";
import { requirePool } from "@/lib/db/pool";
import { listWorkspaces } from "@/lib/workspace";

export const dynamic = "force-dynamic";

const schema = z.object({ workspaceId: z.string().max(64) });

export async function POST(request: Request) {
  const session = isDbConfigured() ? await getSessionUser() : null;
  if (!session) return NextResponse.json({ message: "Please sign in again." }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  const target = parsed.success
    ? (await listWorkspaces(session.id)).find((item) => item.id === parsed.data.workspaceId)
    : undefined;
  if (!target) return NextResponse.json({ message: "You are not a member of that workspace." }, { status: 404 });

  // Opening a workspace you were invited to accepts the invitation.
  if (target.invited) {
    await requirePool().query(
      "UPDATE members SET status = 'active' WHERE user_id = ? AND workspace_id = ? AND status = 'invited'",
      [session.id, target.id],
    );
  }
  await selectWorkspace(target.id);
  return NextResponse.json({ ok: true });
}
