import type { Metadata } from "next";
import { EmailCampaigns } from "@/components/email/email-campaigns";
import { getCampaigns, getEmailLists, getEmailUsage } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Email Campaigns" };

export default async function EmailPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const query = await searchParams;
  const ctx = await getWorkspaceContext();
  const [campaigns, lists, sentThisMonth] = await Promise.all([
    getCampaigns(ctx),
    getEmailLists(ctx),
    getEmailUsage(ctx),
  ]);
  const plan = planFor(ctx.workspace.planId);

  return (
    <EmailCampaigns
      initialCampaigns={campaigns}
      emailLists={lists}
      demo={ctx.demo}
      planName={plan.name}
      emailLimit={plan.emails}
      sentThisMonth={sentThisMonth}
      openNew={query.new === "1"}
    />
  );
}
