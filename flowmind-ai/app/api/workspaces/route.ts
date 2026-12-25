import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { createWorkspace, findUserById } from "@/lib/auth/users";
import { selectWorkspace } from "@/lib/auth/workspace-cookie";
import { isDbConfigured } from "@/lib/db/config";
import { listWorkspaces } from "@/lib/workspace";

export const dynamic = "force-dynamic";

/** Each workspace gets its own free credits, so the number a user owns is capped. */
const MAX_OWNED = 3;
const schema = z.object({ name: z.string().trim().min(2, "Workspace name is too short.").max(80) });

export async function GET() {
  const session = isDbConfigured() ? await getSessionUser() : null;
  return NextResponse.json({ workspaces: session ? await listWorkspaces(session.id) : [] });
}

export async function POST(request: Request) {
  if (!isDbConfigured()) {
    return NextResponse.json({ message: "Connect a database to create workspaces." }, { status: 501 });
  }
  const session = await getSessionUser();
  if (!session) return NextResponse.json({ message: "Please sign in again." }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ message: parsed.error.issues[0]?.message ?? "Enter a name." }, { status: 400 });
  }

  const owned = (await listWorkspaces(session.id)).filter((item) => item.role === "owner" && !item.invited);
  if (owned.length >= MAX_OWNED) {
    return NextResponse.json({ message: `You can own up to ${MAX_OWNED} workspaces.` }, { status: 403 });
  }

  const user = await findUserById(session.id);
  if (!user) return NextResponse.json({ message: "Please sign in again." }, { status: 401 });

  const workspaceId = await createWorkspace(user, parsed.data.name);
  await selectWorkspace(workspaceId);
  return NextResponse.json({ workspaceId }, { status: 201 });
}
