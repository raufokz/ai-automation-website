import { NextResponse } from "next/server";
import { getIntegrations } from "@/lib/data";
import { demoIntegrations } from "@/lib/demo-data";
import { integrationToggleSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Integration } from "@/lib/types";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getWorkspaceContext();
  const integrations = await getIntegrations(ctx);
  return NextResponse.json({ integrations, demo: ctx.demo });
}

/**
 * Connect or disconnect a provider.
 *
 * In connected mode this records intent in `integrations`. OAuth providers
 * still need their own consent flow; the note in each card makes that clear and
 * the env-ready badge shows whether the server credential exists.
 */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  if (ctx.role === "member") {
    return NextResponse.json(
      { error: "forbidden", message: "Only owners and admins can change integrations." },
      { status: 403 },
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = integrationToggleSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_integration", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const { provider, action } = parsed.data;
  const connected = action === "connect";
  const accountLabel = parsed.data.accountLabel ?? (connected ? "Workspace connection" : null);

  if (ctx.demo) {
    const seed = demoIntegrations.find((integration) => integration.provider === provider);
    const integration: Integration = {
      id: seed?.id ?? `int_${provider}`,
      provider,
      status: connected ? "connected" : "disconnected",
      accountLabel: connected ? accountLabel : null,
      connectedAt: connected ? new Date().toISOString() : null,
    };
    return NextResponse.json({ integration, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const row = {
    workspace_id: ctx.workspace.id,
    provider,
    status: connected ? "connected" : "disconnected",
    account_label: connected ? accountLabel : null,
    connected_at: connected ? new Date().toISOString() : null,
  };

  const { data: existing } = await db
    .from("integrations")
    .select("id")
    .eq("workspace_id", ctx.workspace.id)
    .eq("provider", provider)
    .maybeSingle();

  const query = existing
    ? db.from("integrations").update(row).eq("id", existing.id)
    : db.from("integrations").insert(row);

  const { data, error } = await query
    .select("id, provider, status, account_label, connected_at")
    .single();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({
    integration: {
      id: data.id,
      provider: data.provider,
      status: data.status,
      accountLabel: data.account_label,
      connectedAt: data.connected_at,
    } satisfies Integration,
  });
}
