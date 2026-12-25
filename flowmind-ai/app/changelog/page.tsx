import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { Reveal } from "@/components/marketing/reveal";

export const metadata: Metadata = {
  title: "Changelog — AI Automation",
  description: "Product updates and improvements shipped to AI Automation.",
  alternates: { canonical: "/changelog" },
};

const entries = [
  { date: "2026-12-24", title: "More tools built in", items: ["AI chat, forms, tables, e-signature and website analytics", "Bookings, live chat inbox, projects, docs, studio and Telegram bots", "Real email notifications and workspace deletion"] },
  { date: "2026-05-14", title: "Braid-inspired redesign, dark mode & SEO pages", items: ["New light Braid-inspired UI across marketing, auth and dashboard", "Dark mode toggle with theme persistence", "Public SEO pages: features, pricing, tools, blog, about, contact, legal", "AI Automation rebrand for ai-automation-services.io"] },
  { date: "2026-05-10", title: "Tools Hub: SEO Audit & Email Outreach", items: ["Native SEO audit with real on-page checks and scoring", "Email outreach with Gmail SMTP / Brevo, merge tags and spintax", "Send logs, plan limits and credit enforcement"] },
  { date: "2026-05-01", title: "Core platform", items: ["Visual workflow builder", "AI chatbots with knowledge base", "CRM pipeline and lead scoring", "Email campaigns and analytics", "Stripe billing and workspace credits"] },
];

export default function ChangelogPage() {
  return (
    <MarketingShell>
      <PageHero kicker="Changelog" title="What's new in AI Automation" description="Product improvements, new tools, and fixes — shipped continuously." />
      <section className="bg-white py-20 sm:py-24">
        <div className="container max-w-4xl space-y-6">
          {entries.map((e, i) => (
            <Reveal key={e.date} delay={i * 0.05}>
              <article className="braid-card p-6 sm:p-8">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#187adc]">{e.date}</span>
                  <span className="h-1 w-1 rounded-full bg-slate-300" />
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Release</span>
                </div>
                <h2 className="mt-3 font-display text-[26px] font-medium tracking-[-0.03em] text-[#1f2a47]">{e.title}</h2>
                <ul className="mt-5 space-y-2">
                  {e.items.map((item) => (
                    <li key={item} className="flex items-start gap-3 text-[14px] text-slate-600">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3f7bf7]" />
                      {item}
                    </li>
                  ))}
                </ul>
              </article>
            </Reveal>
          ))}
        </div>
      </section>
    </MarketingShell>
  );
}
