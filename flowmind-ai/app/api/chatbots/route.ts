import { NextResponse } from "next/server";
import { getChatbots } from "@/lib/data";
import { demoChatbots } from "@/lib/demo-data";
import { planFor } from "@/lib/plans";
import { chatbotWriteSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Chatbot } from "@/lib/types";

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

export async function GET() {
  const ctx = await getWorkspaceContext();
  const chatbots = await getChatbots(ctx);
  return NextResponse.json({ chatbots, demo: ctx.demo });
}

/** Create a chatbot. Plan limits count every bot, draft or active. */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = chatbotWriteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_chatbot", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const plan = planFor(ctx.workspace.planId);
  const existing = ctx.demo ? demoChatbots.length : await countChatbots(ctx.workspace.id);
  if (plan.chatbots !== null && existing >= plan.chatbots) {
    return NextResponse.json(
      {
        error: "chatbot_limit",
        message: `Your ${plan.name} plan includes ${plan.chatbots} chatbot${plan.chatbots === 1 ? "" : "s"}. Upgrade to add more.`,
        limit: plan.chatbots,
      },
      { status: 403 },
    );
  }

  const { name, description, systemPrompt, personality, model, temperature, status } = parsed.data;
  const channels = parsed.data.channels ?? { website: true, whatsapp: false, telegram: false };

  if (ctx.demo) {
    const chatbot: Chatbot = {
      id: `bot_demo_${crypto.randomUUID()}`,
      name,
      description,
      systemPrompt:
        systemPrompt ||
        `You are ${name}, a helpful assistant for ${ctx.workspace.name}. Answer using the knowledge base, stay concise, and never invent pricing or policy.`,
      personality: personality || "Friendly, concise, helpful",
      model,
      temperature,
      channels,
      embedKey: `fm_demo_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
      status,
      conversations: 0,
      messages: 0,
      updatedAt: new Date().toISOString(),
    };
    return NextResponse.json({ chatbot, demo: true }, { status: 201 });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("chatbots")
    .insert({
      workspace_id: ctx.workspace.id,
      name,
      description,
      system_prompt:
        systemPrompt ||
        `You are ${name}, a helpful assistant for ${ctx.workspace.name}. Answer using the knowledge base, stay concise, and never invent pricing or policy.`,
      personality: personality || "Friendly, concise, helpful",
      model,
      temperature,
      channels,
      status,
      embed_key: `fm_live_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`,
      created_by: ctx.user.id,
    })
    .select(CHATBOT_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: "create_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ chatbot: mapChatbot(data) }, { status: 201 });
}

async function countChatbots(workspaceId: string) {
  const db = createDbClient();
  if (!db) return 0;
  const { count } = await db
    .from("chatbots")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return count ?? 0;
}
