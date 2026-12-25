import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Bot, Mail, Search, Shield, Workflow, Zap, Users, BarChart3, BrainCircuit } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { Features } from "@/components/marketing/features";
import { WorkflowSpotlight } from "@/components/marketing/workflow-spotlight";
import { Reveal, Stagger } from "@/components/marketing/reveal";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Features — AI workflows, chatbots, CRM, email & SEO tools",
  description:
    "Explore AI Automation features: visual workflow builder, RAG chatbots, email outreach, CRM, AI agents, SEO tools, projects, docs, bookings and more. Built for real business growth.",
  alternates: { canonical: "/features" },
  openGraph: { title: "Features — AI Automation", description: "Everything you need to automate growth: workflows, chatbots, email, CRM, agents and SEO.", url: "/features" },
};

const pillars = [
  { icon: Workflow, title: "Workflow builder", text: "Build multi-step automations with triggers, AI nodes, conditions, delays and integrations — no glue code.", href: "#workflows" },
  { icon: Bot, title: "AI chatbots", text: "Train bots on your docs and website. Answer customers 24/7 with grounded, cited responses.", href: "#chatbots" },
  { icon: Mail, title: "Email outreach", text: "Send personalised campaigns through Gmail or Brevo with merge tags, spintax and send logs.", href: "#email" },
  { icon: Users, title: "CRM & pipeline", text: "Capture leads, score them with AI, track stages and follow up at the right moment.", href: "#crm" },
  { icon: BrainCircuit, title: "AI agents", text: "Give agents goals and tools to research, draft, and execute tasks with a full trace.", href: "#agents" },
  { icon: Search, title: "SEO audit", text: "Run real on-page audits with actionable checks for titles, meta, headings, OG, schema and more.", href: "#seo" },
];

export default function FeaturesPage() {
  return (
    <MarketingShell>
      <PageHero
        kicker="Platform features"
        title={<>One platform. <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">Every growth tool.</span></>}
        description="AI Automation combines workflows, chatbots, email, CRM, AI agents and SEO tools in one workspace — so your team moves faster with less tool sprawl."
      >
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild className="braid-cta h-11 rounded-full px-6">
            <Link href="/signup">Start free <ArrowUpRight className="h-4 w-4" /></Link>
          </Button>
          <Button asChild variant="outline" className="h-11 rounded-full px-6">
            <Link href="/pricing">See pricing</Link>
          </Button>
        </div>
      </PageHero>

      <section className="bg-white py-20 sm:py-24">
        <div className="container">
          <Reveal>
            <div className="mx-auto max-w-3xl text-center">
              <div className="braid-kicker mx-auto mb-5">What you can build</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[48px]">Built for real operators.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">Each feature is designed to work alone and even better together.</p>
            </div>
          </Reveal>
          <Stagger className="mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {pillars.map((p) => (
              <Reveal key={p.title}>
                <a href={p.href} className="braid-card group block h-full p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div className="mb-4 grid h-11 w-11 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]">
                    <p.icon className="h-5 w-5" />
                  </div>
                  <h3 className="font-display text-[22px] font-medium tracking-[-0.02em] text-[#1f2a47]">{p.title}</h3>
                  <p className="mt-2 text-[13px] leading-relaxed text-slate-500">{p.text}</p>
                  <span className="mt-4 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#187adc]">Learn more <ArrowUpRight className="h-3 w-3" /></span>
                </a>
              </Reveal>
            ))}
          </Stagger>
        </div>
      </section>

      <div id="workflows"><Features /></div>
      <div id="chatbots"><WorkflowSpotlight /></div>

      <section id="email" className="bg-[#f9fafb] py-20 sm:py-24">
        <div className="container grid items-center gap-10 lg:grid-cols-2">
          <Reveal>
            <div>
              <div className="braid-kicker mb-5">Email outreach</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">Personalised outreach, your sender.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">Connect Gmail SMTP or Brevo, import leads, use merge tags and spintax, and send campaigns with real delivery logs. Plan limits are enforced before sending.</p>
              <ul className="mt-6 space-y-3">
                {["Gmail app-password SMTP or Brevo API", "Merge tags like {{name}} and {{company}}", "Spintax variations for natural copy", "Per-send logs with provider message IDs"].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[13px] text-slate-600"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3f7bf7]/10 text-[#187adc]"><Zap className="h-3 w-3" /></span>{t}</li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="braid-card p-6 sm:p-8">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Campaign preview</div>
              <div className="mt-4 space-y-3">
                <div className="rounded-2xl border border-black/[0.06] bg-[#fbfbfc] p-4"><p className="text-[11px] text-slate-400">Subject</p><p className="mt-1 text-[14px] text-[#1f2a47]">Quick idea for {"{{company}}"}</p></div>
                <div className="rounded-2xl border border-black/[0.06] bg-[#fbfbfc] p-4"><p className="text-[11px] text-slate-400">Body</p><p className="mt-1 text-[13px] leading-relaxed text-slate-600">Hi {"{{name}}"}, I noticed {"{{company}}"} is growing fast — we built AI Automation to help teams automate follow-ups and lead qualification without adding headcount...</p></div>
                <div className="flex gap-2"><span className="braid-chip">Gmail SMTP</span><span className="braid-chip">Tracked</span><span className="braid-chip">Personalized</span></div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="crm" className="bg-white py-20 sm:py-24">
        <div className="container grid items-center gap-10 lg:grid-cols-2">
          <Reveal className="order-2 lg:order-1">
            <div className="braid-card p-6 sm:p-8">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Pipeline</div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-[12px]">
                {[
                  { stage: "New", items: ["Acme Co", "Nova Labs"] },
                  { stage: "Qualified", items: ["Pixel Inc", "Growthly"] },
                  { stage: "Won", items: ["Orbit AI"] },
                ].map((col) => (
                  <div key={col.stage} className="rounded-2xl bg-[#f7f8fa] p-3">
                    <p className="mb-2 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">{col.stage}</p>
                    <div className="space-y-2">{col.items.map((it) => <div key={it} className="rounded-xl border border-black/[0.06] bg-white px-3 py-2 text-[#1f2a47]">{it}</div>)}</div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.08} className="order-1 lg:order-2">
            <div>
              <div className="braid-kicker mb-5">CRM</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">A pipeline that stays up to date.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">Capture leads from chatbots, forms and campaigns. Score them with AI, add notes and move deals forward without switching tools.</p>
              <ul className="mt-6 space-y-3">
                {["AI lead scoring with reasons", "Stages, notes, tags and reminders", "Connected to workflows and email"].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[13px] text-slate-600"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3f7bf7]/10 text-[#187adc]"><Users className="h-3 w-3" /></span>{t}</li>
                ))}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="agents" className="bg-[#f9fafb] py-20 sm:py-24">
        <div className="container grid items-center gap-10 lg:grid-cols-2">
          <Reveal>
            <div>
              <div className="braid-kicker mb-5">AI agents</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">Agents that do the busy work.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">Give an agent a goal and the tools it needs. It can research, draft, call APIs and report back with a transparent task trace.</p>
              <ul className="mt-6 space-y-3">
                {["Goal-driven task execution", "Tool use with visible trace", "Human-in-the-loop friendly"].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[13px] text-slate-600"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3f7bf7]/10 text-[#187adc]"><BrainCircuit className="h-3 w-3" /></span>{t}</li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div className="braid-card p-6 sm:p-8">
              <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">Agent trace</div>
              <div className="mt-4 space-y-3">
                {["Understand goal: qualify inbound lead", "Lookup company website and context", "Score lead and draft follow-up", "Create CRM note and suggest next step"].map((step, i) => (
                  <div key={step} className="flex items-center gap-3 rounded-2xl border border-black/[0.06] bg-[#fbfbfc] px-4 py-3">
                    <span className="grid h-6 w-6 place-items-center rounded-full bg-[#3f7bf7]/10 font-mono text-[10px] text-[#187adc]">{i + 1}</span>
                    <span className="text-[13px] text-slate-600">{step}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="seo" className="bg-white py-20 sm:py-24">
        <div className="container grid items-center gap-10 lg:grid-cols-2">
          <Reveal>
            <div className="braid-card p-6 sm:p-8">
              <div className="flex items-center justify-between">
                <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400">SEO audit</div>
                <div className="rounded-full bg-emerald-50 px-3 py-1 font-mono text-[10px] text-emerald-700">Score 86/100</div>
              </div>
              <div className="mt-5 space-y-3">
                {[["Title tag", "Pass"], ["Meta description", "Pass"], ["H1 heading", "Pass"], ["Image alt coverage", "Needs work"], ["Open Graph tags", "Pass"], ["Schema markup", "Warning"]].map(([label, status]) => (
                  <div key={label} className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#fbfbfc] px-4 py-3 text-[13px]">
                    <span className="text-slate-700">{label}</span>
                    <span className={status === "Pass" ? "text-emerald-600" : status === "Warning" ? "text-amber-600" : "text-rose-600"}>{status}</span>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
          <Reveal delay={0.08}>
            <div>
              <div className="braid-kicker mb-5">SEO tools</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">Real audits. Real fixes.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">Run a native on-page SEO audit against any public URL. Get a clear score, actionable checks and a report you can act on — no fake numbers.</p>
              <ul className="mt-6 space-y-3">
                {["Title/meta/headings/canonical checks", "Open Graph & structured data signals", "Link and image coverage analysis", "SSRF-safe fetching for security"].map((t) => (
                  <li key={t} className="flex items-start gap-3 text-[13px] text-slate-600"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3f7bf7]/10 text-[#187adc]"><Search className="h-3 w-3" /></span>{t}</li>
                ))}
              </ul>
              <div className="mt-8">
                <Button asChild className="braid-cta h-11 rounded-full px-6"><Link href="/tools">Open tools hub <ArrowUpRight className="h-4 w-4" /></Link></Button>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section id="faq" className="bg-[#f9fafb] py-16">
        <div className="container">
          <Reveal>
            <div className="mx-auto max-w-3xl rounded-[28px] border border-black/[0.07] bg-white p-8 text-center shadow-sm sm:p-10">
              <div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]"><Shield className="h-5 w-5" /></div>
              <h2 className="font-display text-[28px] font-medium tracking-[-0.03em] text-[#1f2a47]">Built with security and control in mind</h2>
              <p className="mt-3 text-[14px] leading-relaxed text-slate-500">Workspace isolation, plan-based limits, audit-friendly logs, and safe-by-default tool behavior like SSRF-blocked URL fetching.</p>
            </div>
          </Reveal>
        </div>
      </section>
    </MarketingShell>
  );
}
