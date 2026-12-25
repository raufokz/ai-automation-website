import { NextResponse } from "next/server";
import { demoChatbots } from "@/lib/demo-data";
import { chatbotPatchSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Chatbot } from "@/lib/types";
import { ensureSchema } from "@/lib/db/migrate";
import { disconnectTelegram, telegramChannel } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const CHATBOT_COLUMNS =
  "id, name, description, system_prompt, personality, model, temperature, channels, embed_key, status, conversations_count, messages_count, updated_at";

function mapChatbot(row: any): Chatbot {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    systemPrompt: row.system_prompt ?? "",
    personality: row.personality ?? "",
    model: row.model ?? "gpt-4o-mini",
    temperature: Number(row.temperature ?? 0.3),
    channels: row.channels ?? { website: true, whatsapp: false, telegram: false },
    embedKey: row.embed_key ?? "",
    status: row.status ?? "draft",
    conversations: row.conversations_count ?? 0,
    messages: row.messages_count ?? 0,
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = chatbotPatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_chatbot", message: firstIssue(parsed.error) }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "empty_patch", message: "Nothing to update." }, { status: 400 });
  }

  if (ctx.demo) {
    const seed = demoChatbots.find((bot) => bot.id === params.id);
    const updated: Chatbot = {
      ...(seed ?? {
        id: params.id,
        name: "Untitled chatbot",
        description: "",
        systemPrompt: "",
        personality: "",
        model: "gpt-4o-mini",
        temperature: 0.3,
        channels: { website: true, whatsapp: false, telegram: false },
        embedKey: `fm_demo_${params.id.slice(-12)}`,
        status: "draft",
        conversations: 0,
        messages: 0,
        updatedAt: new Date().toISOString(),
      }),
      ...parsed.data,
      updatedAt: new Date().toISOString(),
    };
    return NextResponse.json({ chatbot: updated, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  // Map any camelCase request fields to their snake_case column names.
  const { systemPrompt, ...rest } = parsed.data;
  const update: Record<string, unknown> = { ...rest, updated_at: new Date().toISOString() };
  if (systemPrompt !== undefined) update.system_prompt = systemPrompt;

  const { data, error } = await db
    .from("chatbots")
    .update(update)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .select(CHATBOT_COLUMNS)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "not_found", message: "Chatbot not found." }, { status: 404 });
  }

  return NextResponse.json({ chatbot: mapChatbot(data) });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return NextResponse.json(
      { error: "forbidden", message: "Only owners and admins can delete chatbots." },
      { status: 403 },
    );
  }

  if (ctx.demo) {
    return NextResponse.json({ ok: true, deleted: params.id, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  await ensureSchema();
  const channel = await telegramChannel(params.id);
  if (channel?.workspaceId === ctx.workspace.id) await disconnectTelegram(params.id);

  const { error } = await db
    .from("chatbots")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deleted: params.id });
}
