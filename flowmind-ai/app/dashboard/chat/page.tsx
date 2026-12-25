import type { Metadata } from "next";
import { ChatView } from "@/components/chat/chat-view";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "AI Chat" };

export default async function ChatPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="AI Chat" />;
  return <ChatView />;
}
