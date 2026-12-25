import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";

export const metadata: Metadata = {
  title: "Terms of Service — AI Automation",
  description: "The terms governing use of AI Automation.",
  alternates: { canonical: "/terms" },
};

const sections = [
  ["Using AI Automation", "By using AI Automation, you agree to these terms. You must provide accurate account information and keep your credentials secure. You are responsible for activity in your workspace."],
  ["Plans and billing", "Paid plans are billed through Stripe. Plan limits (credits, emails, workflows, seats, etc.) apply based on your active plan. We may change pricing with reasonable notice."],
  ["Acceptable use", "You may not use the service for spam, abuse, illegal activity, unauthorized data access, or to violate third-party rights. Email outreach features must be used in compliance with applicable laws and provider rules."],
  ["AI outputs", "AI-generated outputs may be inaccurate. You are responsible for reviewing outputs before using them in customer-facing or business-critical contexts."],
  ["Integrations and electronic signatures", "Third-party services are used under their own terms. E-Sign records a simple electronic signature; you are responsible for checking that this is enough for your document and country."],
  ["Availability and changes", "We may update, improve, or discontinue features. We aim for reliable service but do not guarantee uninterrupted availability."],
  ["Liability", "To the maximum extent permitted by law, AI Automation is provided \"as is\" and our liability is limited to the amount you paid for the service in the relevant period."],
  ["Contact", "Questions about these terms: hello@ai-automation-services.io."],
];

export default function TermsPage() {
  return (
    <MarketingShell showCta={false}>
      <PageHero kicker="Legal" title="Terms of Service" description="The rules for using AI Automation." align="left" />
      <section className="bg-white py-16 sm:py-20">
        <div className="container max-w-4xl">
          <div className="space-y-8">
            {sections.map(([title, body]) => (
              <div key={title} className="border-b border-black/[0.06] pb-8 last:border-0">
                <h2 className="font-display text-[24px] font-medium tracking-[-0.02em] text-[#1f2a47]">{title}</h2>
                <p className="mt-3 text-[14px] leading-relaxed text-slate-600">{body}</p>
              </div>
            ))}
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-slate-400">Last updated: May 2026</p>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
