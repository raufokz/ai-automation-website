import { NextResponse } from "next/server";
import { demoChatbotReply, openAiConfigured } from "@/lib/ai";
import { answerChatbot, persistConversation } from "@/lib/chatbot";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { getChatbot } from "@/lib/data";
import { demoChatbotDocuments, demoChatbots } from "@/lib/demo-data";
import { CREDIT_COSTS } from "@/lib/plans";
import { chatbotChatSchema, firstIssue } from "@/lib/schemas";
import { getWorkspaceContext } from "@/lib/workspace";
import type { ChatMessage } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/chatbots/:id/chat
 *
 * Every message costs 1 credit. The balance is checked before the model call
 * and charged only after a response is produced. Connected mode persists the
 * conversation and both messages; demo mode returns a clearly simulated reply.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  const body = await request.json().catch(() => null);
  const parsed = chatbotChatSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_message", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const { message, history, documentNames } = parsed.data;
  const bot = await resolveBot(ctx, params.id, parsed.data.bot);
  if (!bot) {
    return NextResponse.json({ error: "not_found", message: "Chatbot not found." }, { status: 404 });
  }

  const required = CREDIT_COSTS.chatbot_message;
  const preflight = checkCredits(ctx, required);
  if (!preflight.ok) {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `A chatbot message costs ${required} credit and you have ${preflight.remaining ?? 0} left. Nothing was sent or charged.`,
        required,
        remaining: preflight.remaining,
      },
      { status: 402 },
    );
  }

  let usedDocuments: string[] = [];
  if (ctx.demo) {
    usedDocuments = Array.from(
      new Set([
        ...demoChatbotDocuments.filter((doc) => doc.chatbotId === params.id).map((doc) => doc.name),
        ...documentNames,
      ]),
    ).slice(0, 10);
  }

  let reply: string;
  try {
    if (ctx.demo) {
      reply = demoChatbotReply({
        botName: bot.name,
        userMessage: message,
        documentNames: usedDocuments,
        history: history.map((turn) => ({ role: turn.role, content: turn.content })),
      });
    } else {
      if (!openAiConfigured()) {
        return NextResponse.json(
          {
            error: "ai_unavailable",
            message:
              "OPENAI_API_KEY is not configured, so the chatbot could not reply. Nothing was charged. Add the key to enable live answers.",
          },
          { status: 503 },
        );
      }

      const answer = await answerChatbot({
        workspaceId: ctx.workspace.id,
        chatbotId: params.id,
        bot,
        message,
        history,
      });
      reply = answer.reply;
      usedDocuments = answer.sources;
    }
  } catch (error) {
    return NextResponse.json(
      {
        error: "ai_failed",
        message: error instanceof Error ? error.message : "The model could not answer. Nothing was charged.",
      },
      { status: 502 },
    );
  }

  const charge = await consumeCredits(ctx, {
    action: "chatbot_message",
    metadata: { chatbot_id: params.id, chatbot_name: bot.name },
  });

  const assistantMessage: ChatMessage = {
    id: ctx.demo ? `msg_demo_${crypto.randomUUID()}` : crypto.randomUUID(),
    role: "assistant",
    content: reply,
    createdAt: new Date().toISOString(),
    credits: required,
  };

  let conversationId = parsed.data.conversationId ?? null;

  if (!ctx.demo) {
    conversationId = await persistConversation({
      workspaceId: ctx.workspace.id,
      chatbotId: params.id,
      conversationId,
      userMessage: message,
      reply,
      replyId: assistantMessage.id,
      credits: required,
    });
  }

  return NextResponse.json({
    reply,
    message: assistantMessage,
    conversationId,
    creditsUsed: required,
    creditsRemaining: charge.remaining,
    creditWarning: charge.ok ? undefined : charge.message,
    documentsUsed: usedDocuments,
    demo: ctx.demo,
  });
}

async function resolveBot(
  ctx: Awaited<ReturnType<typeof getWorkspaceContext>>,
  id: string,
  snapshot?: { name: string; systemPrompt?: string; personality?: string; model?: string; temperature?: number },
) {
  if (ctx.demo) {
    // Prefer the snapshot when the builder sends one: demo bots can live in
    // localStorage and may have unsaved-to-server prompt edits.
    if (snapshot) {
      return {
        ...snapshot,
        systemPrompt: snapshot.systemPrompt ?? "",
        personality: snapshot.personality ?? "",
        model: snapshot.model ?? "gpt-4o-mini",
        temperature: snapshot.temperature ?? 0.3,
      };
    }
    const seeded = demoChatbots.find((bot) => bot.id === id);
    if (seeded) return seeded;
    return {
      name: "AI Automation Assistant",
      systemPrompt: "You are AI Automation Assistant. Be concise and helpful.",
      personality: "Friendly",
      model: "gpt-4o-mini",
      temperature: 0.3,
    };
  }
  return getChatbot(ctx, id);
}
