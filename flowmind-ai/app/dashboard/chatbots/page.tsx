import type { Metadata } from "next";
import { ChatbotList } from "@/components/chatbots/chatbot-list";
import { getChatbots } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Chatbots" };

export default async function ChatbotsPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  const ctx = await getWorkspaceContext();
  const [chatbots] = await Promise.all([getChatbots(ctx)]);
  const plan = planFor(ctx.workspace.planId);

  return (
    <ChatbotList
      initialChatbots={chatbots}
      demo={ctx.demo}
      planName={plan.name}
      chatbotLimit={plan.chatbots}
      openNew={searchParams.new === "1"}
    />
  );
}
