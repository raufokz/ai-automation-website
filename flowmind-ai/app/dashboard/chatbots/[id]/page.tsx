import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChatbotBuilder } from "@/components/chatbots/chatbot-builder";
import { getChatbot, getChatbotDocuments } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Chatbot builder" };

export default async function ChatbotBuilderPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  const chatbot = await getChatbot(ctx, params.id);

  // Chatbots created in the demo browser live in localStorage, so the server
  // cannot resolve them. Render the builder and hydrate it on the client.
  const isDemoLocal = ctx.demo && params.id.startsWith("bot_demo_");
  if (!chatbot && !isDemoLocal) notFound();

  const documents = chatbot ? await getChatbotDocuments(ctx, params.id) : [];
  const plan = planFor(ctx.workspace.planId);

  return (
    <ChatbotBuilder
      initialChatbot={chatbot}
      initialDocuments={documents}
      demo={ctx.demo}
      chatbotId={params.id}
      planName={plan.name}
    />
  );
}
