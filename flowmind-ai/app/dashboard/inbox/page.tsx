import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { InboxView } from "@/components/inbox/inbox-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Inbox" };

export default async function InboxPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Inbox" />;
  return <InboxView />;
}
