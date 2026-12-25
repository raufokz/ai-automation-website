import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { ToolsCatalogClient } from "./tools-catalog-client";

export const metadata: Metadata = {
  title: "Tools — automation, CRM, bookings, docs, media and SEO",
  description: "Workflows, AI chat and chatbots, CRM, email, forms, bookings, projects, docs, e-signature, screen recording, SEO and website analytics in one place.",
  alternates: { canonical: "/tools" },
  openGraph: {
    title: "AI Automation Tools",
    description: "Every business tool you need, built into one account.",
    url: "/tools",
  },
};

export default function ToolsPage() {
  return (
    <MarketingShell>
      <PageHero
        kicker="Tools hub"
        title={<>Tools that actually <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">do the work</span>.</>}
        description="Automate work, talk to customers, run projects and grow your website. Every tool below is built in and ready to use."
      />
      <ToolsCatalogClient />
    </MarketingShell>
  );
}
