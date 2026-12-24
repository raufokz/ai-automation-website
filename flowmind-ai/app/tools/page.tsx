import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { ToolsCatalogClient } from "./tools-catalog-client";

export const metadata: Metadata = {
  title: "Tools Hub — SEO Audit, Email Outreach & Open-Source Studio",
  description:
    "Use AI Automation's native SEO audit and email outreach tools, plus a curated catalog of self-hosted open-source tools for automation, AI, analytics, CRM and more.",
  alternates: { canonical: "/tools" },
  openGraph: {
    title: "AI Automation Tools Hub",
    description: "Native SEO & email tools plus a curated open-source studio catalog.",
    url: "/tools",
  },
};

export default function ToolsPage() {
  return (
    <MarketingShell>
      <PageHero
        kicker="Tools hub"
        title={<>Tools that actually <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">do the work</span>.</>}
        description="Run a real SEO audit, send personalized outreach, and explore a curated studio of open-source apps you can self-host and connect to AI Automation."
      />
      <ToolsCatalogClient />
    </MarketingShell>
  );
}
