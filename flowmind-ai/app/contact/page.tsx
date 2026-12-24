import type { Metadata } from "next";
import { Mail, MessageSquare, Clock } from "lucide-react";
import { ContactForm } from "@/components/marketing/contact-form";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { Reveal } from "@/components/marketing/reveal";

export const metadata: Metadata = {
  title: "Contact — AI Automation",
  description: "Contact AI Automation for sales, support, or partnership questions. We usually respond within one business day.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage() {
  return (
    <MarketingShell showCta={false}>
      <PageHero
        kicker="Contact"
        title={<>Let's talk about your <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">automation</span>.</>}
        description="Have a question about features, pricing, or setup? Send us a message and we'll point you in the right direction."
      />
      <section className="bg-white py-20 sm:py-24">
        <div className="container grid gap-8 lg:grid-cols-[1fr_1.1fr]">
          <Reveal>
            <div className="space-y-5">
              <div className="braid-card p-6">
                <div className="flex items-start gap-4">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]"><Mail className="h-5 w-5" /></div>
                  <div>
                    <h2 className="font-display text-[20px] font-medium text-[#1f2a47]">Email us</h2>
                    <p className="mt-1 text-[13px] text-slate-500">For support, sales or general questions.</p>
                    <a href="mailto:hello@ai-automation-services.io" className="mt-3 inline-block text-[14px] font-medium text-[#187adc] hover:underline">hello@ai-automation-services.io</a>
                  </div>
                </div>
              </div>
              <div className="braid-card p-6">
                <div className="flex items-start gap-4">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]"><MessageSquare className="h-5 w-5" /></div>
                  <div>
                    <h2 className="font-display text-[20px] font-medium text-[#1f2a47]">Sales & partnerships</h2>
                    <p className="mt-1 text-[13px] text-slate-500">Need a custom plan or agency setup?</p>
                    <a href="mailto:sales@ai-automation-services.io" className="mt-3 inline-block text-[14px] font-medium text-[#187adc] hover:underline">sales@ai-automation-services.io</a>
                  </div>
                </div>
              </div>
              <div className="braid-card p-6">
                <div className="flex items-start gap-4">
                  <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]"><Clock className="h-5 w-5" /></div>
                  <div>
                    <h2 className="font-display text-[20px] font-medium text-[#1f2a47]">Response time</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-slate-500">We usually reply within one business day. Pro and Business plans get priority support.</p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="braid-card p-6 sm:p-8">
              <h2 className="font-display text-[24px] font-medium tracking-[-0.02em] text-[#1f2a47]">Send a message</h2>
              <p className="mt-2 text-[13px] text-slate-500">Tell us a little about what you need.</p>
              <ContactForm />
            </div>
          </Reveal>
        </div>
      </section>
    </MarketingShell>
  );
}
