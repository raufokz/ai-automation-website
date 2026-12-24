import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Shield, Target, Zap, HeartHandshake } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { Reveal, Stagger } from "@/components/marketing/reveal";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "About — AI Automation",
  description: "AI Automation helps businesses automate workflows, outreach, support and growth with practical AI tools. Learn our mission and what we build.",
  alternates: { canonical: "/about" },
};

const values = [
  { icon: Target, title: "Practical over hype", text: "We build tools that do real work: send the email, audit the page, qualify the lead, log the result." },
  { icon: Zap, title: "Fast to value", text: "You should get a useful automation running in minutes, not after weeks of setup." },
  { icon: Shield, title: "Trust by default", text: "Plan limits, safe fetching, clear logs and honest product boundaries are part of the product." },
  { icon: HeartHandshake, title: "Built for operators", text: "Designed for founders, marketers and teams who need outcomes — not another complex tool." },
];

export default function AboutPage() {
  return (
    <MarketingShell>
      <PageHero
        kicker="About AI Automation"
        title={<>We build AI that does the <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">busy work</span>.</>}
        description="AI Automation is an all-in-one platform for workflows, chatbots, email outreach, CRM, SEO tools and autonomous agents. Our goal is simple: help teams grow without growing busywork."
      />
      <section className="bg-white py-20 sm:py-24">
        <div className="container">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <Reveal>
              <div>
                <div className="braid-kicker mb-5">Our mission</div>
                <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">Make automation useful, not complicated.</h2>
                <p className="mt-5 text-[15px] leading-relaxed text-slate-600">Most teams don't need more software. They need their existing work to move faster. AI Automation brings the core growth tools into one workspace: automate lead handling, reply with AI chatbots, run outreach, audit SEO, and track everything in a CRM.</p>
                <p className="mt-4 text-[15px] leading-relaxed text-slate-600">We also believe in honest software. When a tool runs natively, we run it. When a tool is a self-hosted open-source app, we give you the setup and connect it — we don't pretend it's magically bundled inside the browser.</p>
              </div>
            </Reveal>
            <Reveal delay={0.08}>
              <div className="braid-card p-8">
                <div className="grid grid-cols-2 gap-4">
                  {[{v:"20+",l:"Native & studio tools"},{v:"3",l:"Core plans"},{v:"24/7",l:"Automations running"},{v:"1",l:"Workspace for growth"}].map((s)=>(
                    <div key={s.l} className="rounded-2xl bg-[#f7f8fa] p-5">
                      <div className="font-display text-[32px] font-medium tracking-[-0.03em] text-[#1f2a47]">{s.v}</div>
                      <div className="mt-1 text-[12px] text-slate-500">{s.l}</div>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
      <section className="bg-[#f9fafb] py-20 sm:py-24" id="trust">
        <div className="container">
          <Reveal>
            <div className="mx-auto max-w-3xl text-center">
              <div className="braid-kicker mx-auto mb-5">Our values</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">The principles behind the product.</h2>
            </div>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {values.map((v) => (
              <Reveal key={v.title}>
                <div className="braid-card h-full p-6">
                  <div className="mb-4 grid h-11 w-11 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]"><v.icon className="h-5 w-5" /></div>
                  <h3 className="font-display text-[20px] font-medium tracking-[-0.02em] text-[#1f2a47]">{v.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-slate-500">{v.text}</p>
                </div>
              </Reveal>
            ))}
          </Stagger>
          <Reveal delay={0.1}>
            <div className="mt-12 text-center">
              <Button asChild className="braid-cta h-11 rounded-full px-6"><Link href="/contact">Talk to us <ArrowUpRight className="h-4 w-4" /></Link></Button>
            </div>
          </Reveal>
        </div>
      </section>
    </MarketingShell>
  );
}
