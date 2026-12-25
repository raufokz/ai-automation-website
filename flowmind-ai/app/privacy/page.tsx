import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";

export const metadata: Metadata = {
  title: "Privacy Policy — AI Automation",
  description: "Read how AI Automation collects, uses and protects your data.",
  alternates: { canonical: "/privacy" },
};

const sections = [
  ["Information we collect", "We collect account information you provide (name, email, password hash), workspace data you create (workflows, leads, campaigns, chatbot settings), and usage data needed to operate the service (logs, credit usage, billing status)."],
  ["How we use information", "We use data to provide and improve the service, authenticate users, enforce plan limits, process billing, send transactional emails, and prevent abuse. We do not sell your personal data."],
  ["Customer content", "Content you upload or connect (documents, leads, prompts, campaign data) remains yours. It is processed to provide the features you use, such as chatbot answers, audits, and email sending."],
  ["Third-party services", "AI Automation may connect to third-party providers you configure, such as OpenAI, Google, Stripe, Brevo, Telegram and free search, image and AI services. Their processing is governed by their own terms and policies."],
  ["Security", "We use reasonable technical measures including hashed passwords, server-side session storage, workspace-scoped data access, and SSRF protections for user-supplied URLs. No system is perfectly secure; please use strong credentials."],
  ["Data retention", "We keep data while your account is active and as needed to provide the service, comply with legal obligations, resolve disputes, and enforce agreements. You can request deletion by contacting support."],
  ["Your choices", "You can update account information, disconnect integrations, and request access or deletion of your data by emailing hello@ai-automation-services.io."],
  ["Contact", "For privacy questions, contact hello@ai-automation-services.io."],
];

export default function PrivacyPage() {
  return (
    <MarketingShell showCta={false}>
      <PageHero kicker="Legal" title="Privacy Policy" description="How AI Automation handles your data, in plain language." align="left" />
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
