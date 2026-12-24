import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { Pricing } from "@/components/marketing/pricing";
import { Faq } from "@/components/marketing/faq";
import { Reveal } from "@/components/marketing/reveal";
import { Check } from "lucide-react";

export const metadata: Metadata = {
  title: "Pricing — Simple plans for AI automation",
  description:
    "Start free and scale with AI Automation. Transparent plans for workflows, chatbots, email outreach, CRM and AI agents. No hidden fees.",
  alternates: { canonical: "/pricing" },
  openGraph: {
    title: "Pricing — AI Automation",
    description: "Simple, transparent pricing for AI workflows, chatbots, email, CRM and agents.",
    url: "/pricing",
  },
};

const compares = [
  { feature: "AI credits / month", free: "1,000", pro: "10,000", business: "Unlimited" },
  { feature: "Active workflows", free: "3", pro: "20", business: "Unlimited" },
  { feature: "AI chatbots", free: "1", pro: "5", business: "Unlimited" },
  { feature: "Marketing emails / month", free: "300", pro: "10,000", business: "Unlimited" },
  { feature: "AI agents", free: "1", pro: "10", business: "Unlimited" },
  { feature: "Workspace seats", free: "2", pro: "10", business: "Unlimited" },
  { feature: "SEO audit tool", free: "Included", pro: "Included", business: "Included" },
  { feature: "Email outreach tool", free: "Included", pro: "Included", business: "Included" },
  { feature: "Analytics", free: "Basic", pro: "Advanced", business: "Advanced + export" },
  { feature: "Support", free: "Community", pro: "Priority", business: "Dedicated" },
];

export default function PricingPage() {
  return (
    <MarketingShell>
      <PageHero
        kicker="Pricing"
        title={<>Plans that scale with your <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">automation</span></>}
        description="Start free, prove the value, then scale. Every plan includes the workflow builder, CRM, SEO audit and email outreach tools."
      />
      <Pricing />
      <section className="bg-[#f9fafb] py-20 sm:py-24">
        <div className="container">
          <Reveal>
            <div className="mx-auto max-w-3xl text-center">
              <div className="braid-kicker mx-auto mb-5">Compare plans</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[44px]">Everything you need, at every stage.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">A clear breakdown of what each plan includes so you can pick the right fit.</p>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-[24px] border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_20px_48px_-28px_rgba(16,24,40,0.18)]">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left">
                  <thead>
                    <tr className="border-b border-black/[0.07] bg-[#fbfbfc]">
                      <th className="px-6 py-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Feature</th>
                      <th className="px-6 py-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Free</th>
                      <th className="px-6 py-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#187adc]">Pro</th>
                      <th className="px-6 py-4 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">Business</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compares.map((row) => (
                      <tr key={row.feature} className="border-b border-black/[0.05] last:border-0">
                        <td className="px-6 py-4 text-[13px] font-medium text-[#1f2a47]">{row.feature}</td>
                        <td className="px-6 py-4 text-[13px] text-slate-600">{row.free}</td>
                        <td className="px-6 py-4 text-[13px] font-medium text-[#1f2a47]">{row.pro}</td>
                        <td className="px-6 py-4 text-[13px] text-slate-600">{row.business}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.12}>
            <div className="mx-auto mt-8 flex max-w-3xl flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[12px] text-slate-500">
              {["No credit card required", "Cancel anytime", "Real Stripe billing", "Credits reset monthly"].map((t) => (
                <span key={t} className="inline-flex items-center gap-2">
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-[#3f7bf7]/10 text-[#187adc]"><Check className="h-3 w-3" /></span>
                  {t}
                </span>
              ))}
            </div>
          </Reveal>
        </div>
      </section>
      <Faq />
    </MarketingShell>
  );
}
