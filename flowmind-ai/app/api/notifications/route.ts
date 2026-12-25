import { NextResponse } from "next/server";
import { z } from "zod";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { requirePool } from "@/lib/db/pool";
import { NOTIFICATION_DEFAULTS, type NotificationKey } from "@/lib/notification-options";
import { notificationPrefs } from "@/lib/notify";
import { workspaceSender } from "@/lib/system-mail";

export const dynamic = "force-dynamic";

export async function GET() {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  return NextResponse.json({
    prefs: await notificationPrefs(ctx.workspace.id),
    canSend: Boolean(await workspaceSender(ctx.workspace.id)),
  });
}

export async function PATCH(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  if (ctx.role === "member") return fail("Only owners and admins can change notifications.", 403, "forbidden");
  const keys = Object.keys(NOTIFICATION_DEFAULTS) as [NotificationKey, ...NotificationKey[]];
  const parsed = z.object({ key: z.enum(keys), enabled: z.boolean() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return fail("Unknown notification.");
  await requirePool().query(
    "INSERT INTO notification_prefs (workspace_id, pref, enabled) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE enabled = VALUES(enabled)",
    [ctx.workspace.id, parsed.data.key, parsed.data.enabled],
  );
  return NextResponse.json({ ok: true });
}
