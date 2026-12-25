import type { Metadata } from "next";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { SignView } from "@/components/sign/sign-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "E-Sign" };

export default async function SignDashboardPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="E-Sign" />;
  return <SignView role={ctx.role} />;
}
