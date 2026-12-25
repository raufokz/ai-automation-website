import "server-only";

import { NextResponse } from "next/server";
import { ensureSchema } from "@/lib/db/migrate";
import { getWorkspaceContext } from "@/lib/workspace";
import type { WorkspaceContext } from "@/lib/types";

export function fail(message: string, status = 400, error = "invalid_request") {
  return NextResponse.json({ error, message }, { status });
}

/**
 * The signed-in workspace for features that need a real database. Returns a
 * response instead when there is none (demo mode).
 */
export async function liveWorkspace(): Promise<{ ctx: WorkspaceContext; response: null } | { ctx: null; response: NextResponse }> {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return { ctx: null, response: fail("Connect a database to use this feature.", 503, "db_unavailable") };
  await ensureSchema();
  return { ctx, response: null };
}
