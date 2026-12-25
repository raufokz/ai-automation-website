import type { Metadata } from "next";
import { ToolsHub } from "@/components/tools/tools-hub";
import { toolsEncryptionReady } from "@/lib/crypto";
import { planFor } from "@/lib/plans";
import {
  getEmailAccount,
  getMonthlyEmailUsage,
  getOutreachHistory,
  getToolRuns,
  summariseEmailAccount,
} from "@/lib/tools";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Tools Hub" };
export const dynamic = "force-dynamic";

/**
 * The page resolves secrets and usage on the server. The browser only receives
 * the account summary (booleans for saved secrets), never the credentials.
 */
export default async function ToolsPage(props: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await props.searchParams;
  const ctx = await getWorkspaceContext();
  const plan = planFor(ctx.workspace.planId);

  const [account, emailUsage, toolRuns, outreach] = await Promise.all([
    getEmailAccount(ctx),
    getMonthlyEmailUsage(ctx),
    getToolRuns(ctx, 12),
    getOutreachHistory(ctx, 8),
  ]);

  return (
    <ToolsHub
      initialTab={["seo", "email", "media", "repos"].includes(tab ?? "") ? tab! : "seo"}
      demo={ctx.demo}
      role={ctx.role}
      planId={ctx.workspace.planId}
      planName={plan.name}
      credits={ctx.credits}
      emailUsage={emailUsage}
      emailLimit={plan.emails}
      account={account ? summariseEmailAccount(account) : null}
      encryptionReady={toolsEncryptionReady()}
      toolRuns={toolRuns}
      outreach={outreach}
    />
  );
}
