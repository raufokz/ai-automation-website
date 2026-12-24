import type { Metadata } from "next";
import { SiteHeader } from "@/components/marketing/site-header";
import { Hero } from "@/components/marketing/hero";
import { LogoCloud } from "@/components/marketing/logo-cloud";
import { Stats } from "@/components/marketing/stats";
import { Features } from "@/components/marketing/features";
import { WorkflowSpotlight } from "@/components/marketing/workflow-spotlight";
import { HowItWorks } from "@/components/marketing/how-it-works";
import { Pricing } from "@/components/marketing/pricing";
import { Testimonials } from "@/components/marketing/testimonials";
import { Faq } from "@/components/marketing/faq";
import { CtaBand } from "@/components/marketing/cta";
import { SiteFooter } from "@/components/marketing/site-footer";

export const metadata: Metadata = {
  title: "AI Automation — AI automation, chatbots, CRM & email in one platform",
  description:
    "Automate lead qualification, support, email follow-ups and more with AI Automation. Visual workflows, RAG chatbots, CRM and autonomous AI agents. Start free.",
};

export default function LandingPage() {
  return (
    <main className="relative overflow-x-clip bg-white">
      <SiteHeader />
      <Hero />
      <LogoCloud />
      <Stats />
      <Features />
      <WorkflowSpotlight />
      <HowItWorks />
      <Pricing />
      <Testimonials />
      <Faq />
      <CtaBand />
      <SiteFooter />
    </main>
  );
}
