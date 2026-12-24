"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  BarChart3,
  Bot,
  BrainCircuit,
  Check,
  Mail,
  Users,
  Workflow,
  Zap,
} from "lucide-react";
import { SectionHeading } from "./section-heading";
import { Reveal } from "./reveal";
import { cn } from "@/lib/utils";

const features = [
  {
    icon: Workflow,
    category: "Automation",
    title: "Visual workflow automation",
    description:
      "Drag triggers, AI steps, conditions and actions onto a canvas. Link other tools with webhooks and HTTP requests.",
    points: ["Webhook, schedule, form & email triggers", "Branching on any field", "Per-step execution logs"],
    tone: "bg-[#3f7bf7]/[0.08] text-[#187adc] border-[#3f7bf7]/15",
    visual: "workflow",
  },
  {
    icon: Bot,
    category: "Support",
    title: "Chatbots trained on your data",
    description:
      "Upload PDFs, text files or a website URL. Replies are drawn from the matching passages and name their sources.",
    points: ["PDF, TXT & URL ingestion", "Answers with sources", "One-line embed script"],
    tone: "bg-[#8383eb]/[0.1] text-[#5f5fd0] border-[#8383eb]/15",
    visual: "chat",
  },
  {
    icon: Mail,
    category: "Email",
    title: "Email marketing & sequences",
    description: "Connect Brevo, send broadcasts or multi-step follow-ups, and keep a delivery log for every contact.",
    points: ["HTML editor with live preview", "Sequences & broadcasts", "Merge tags & unsubscribe link"],
    tone: "bg-[#ff5d2c]/[0.08] text-[#e6491b] border-[#ff5d2c]/15",
    visual: "email",
  },
  {
    icon: Users,
    category: "Revenue",
    title: "CRM with AI lead scoring",
    description:
      "Website forms and workflows add leads for you. AI scores each one with a reason, and follow-up dates keep them moving.",
    points: ["Kanban pipeline", "AI scoring + reason", "CSV import & export"],
    tone: "bg-[#22c55e]/[0.09] text-[#149447] border-[#22c55e]/15",
    visual: "crm",
  },
  {
    icon: BrainCircuit,
    category: "Agents",
    title: "AI agents",
    description:
      "Give an agent a goal and a task. It plans and drafts the deliverable, and says what still needs a person.",
    points: ["Goal-based tasks", "Full task trace", "Credit-metered runs"],
    tone: "bg-[#1f2a47]/[0.06] text-[#1f2a47] border-[#1f2a47]/15",
    visual: "agent",
  },
  {
    icon: BarChart3,
    category: "Analytics",
    title: "Analytics that tie to credits",
    description:
      "See exactly where every credit goes — by workflow, chatbot, agent and campaign. No surprise bills.",
    points: ["Credit ledger by action", "Top workflows & agents", "Daily usage charts"],
    tone: "bg-[#f5b73d]/[0.14] text-[#a16207] border-[#f5b73d]/20",
    visual: "analytics",
  },
];

function FeatureVisual({ kind }: { kind: string }) {
  if (kind === "workflow") {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {[Zap, BrainCircuit, Workflow].map((Icon, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-black/[0.06] bg-white shadow-sm">
              <Icon className="h-4 w-4 text-[#3f7bf7]" />
            </span>
            {i < 2 && <span className="h-px w-5 bg-gradient-to-r from-[#3f7bf7]/60 to-[#8383eb]/30" />}
          </div>
        ))}
        <span className="ml-1 rounded-full border border-[#22c55e]/20 bg-[#22c55e]/[0.08] px-2 py-0.5 font-mono text-[9px] text-[#149447]">
          98.4%
        </span>
      </div>
    );
  }
  if (kind === "chat") {
    return (
      <div className="space-y-1.5">
        <div className="ml-auto w-3/4 rounded-2xl rounded-tr-sm bg-[#3f7bf7] px-3 py-2 text-[10px] text-white shadow-sm">
          How do credits work?
        </div>
        <div className="w-[85%] rounded-2xl rounded-tl-sm border border-black/[0.06] bg-white px-3 py-2 text-[10px] text-slate-500 shadow-sm">
          Every AI action uses credits — 1 per message. <span className="font-medium text-[#187adc]">Source ↗</span>
        </div>
      </div>
    );
  }
  if (kind === "email") {
    return (
      <div className="space-y-1.5">
        <div className="h-1.5 w-full rounded-full bg-black/[0.06]">
          <div className="h-full w-[59%] rounded-full bg-[linear-gradient(90deg,#ff5d2c,#ff8a5c)]" />
        </div>
        <div className="flex justify-between font-mono text-[9px] text-slate-500">
          <span>8,420 sent</span>
          <span className="text-[#e6491b]">58.9% opens</span>
        </div>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5, 6, 7].map((i) => (
            <span key={i} className="h-5 flex-1 rounded-sm bg-[linear-gradient(to_top,rgba(255,93,44,0.14),rgba(255,93,44,0.5))]" />
          ))}
        </div>
      </div>
    );
  }
  if (kind === "crm") {
    return (
      <div className="flex gap-2">
        {[
          { label: "New", n: 4 },
          { label: "Qualified", n: 3 },
          { label: "Won", n: 2 },
        ].map((col) => (
          <div key={col.label} className="flex-1 rounded-xl border border-black/[0.06] bg-[#f9fafb] p-1.5">
            <p className="mb-1 font-mono text-[8px] uppercase tracking-[0.1em] text-slate-500">{col.label}</p>
            <div className="space-y-1">
              {Array.from({ length: col.n }).map((_, i) => (
                <div key={i} className="h-3 rounded bg-[linear-gradient(90deg,rgba(34,197,94,0.24),rgba(34,197,94,0.06))]" />
              ))}
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (kind === "agent") {
    return (
      <div className="space-y-1">
        {["Searching the web…", "Checking calendar…", "Drafting follow-up…"].map((step) => (
          <div key={step} className="flex items-center gap-2 text-[9px] text-slate-500">
            <span className="grid h-4 w-4 place-items-center rounded-full bg-[#1f2a47]/[0.08] text-[#1f2a47]">
              <Check className="h-2.5 w-2.5" />
            </span>
            {step}
            <span className="ml-auto font-mono text-[#149447]">10 cr</span>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="flex h-[64px] items-end gap-1">
      {[42, 65, 48, 78, 58, 90, 72, 84, 63, 95, 76, 88].map((h, i) => (
        <span
          key={i}
          className="flex-1 rounded-sm bg-[linear-gradient(to_top,rgba(245,183,61,0.18),rgba(245,183,61,0.75))]"
          style={{ height: `${h}%` }}
        />
      ))}
    </div>
  );
}

function VisualPanel({ kind, className }: { kind: string; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-[32px] border border-black/[0.06] bg-[#f1efee] p-5 sm:p-8", className)}>
      <div className="absolute inset-0 soft-grid opacity-60" />
      <div className="relative rounded-2xl border border-black/[0.06] bg-white p-4 shadow-[0_24px_60px_-40px_rgba(16,24,40,0.45)]">
        <div className="mb-3 flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-[#ff5d2c]/45" />
          <span className="h-2 w-2 rounded-full bg-[#f5b73d]/60" />
          <span className="h-2 w-2 rounded-full bg-[#22c55e]/50" />
          <span className="ml-2 font-mono text-[8px] uppercase tracking-[0.14em] text-slate-400">ai-automation / live</span>
        </div>
        <FeatureVisual kind={kind} />
      </div>
    </div>
  );
}

export function Features() {
  const [first, second, ...rest] = features;

  return (
    <section id="features" className="relative bg-[#f9fafb] py-24 sm:py-28">
      <div className="container">
        <SectionHeading
          kicker="One platform"
          title={
            <>
              Everything you need to{" "}
              <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">
                automate growth
              </span>
            </>
          }
          description="Stop stitching together five tools and three automation accounts. AI Automation brings the entire stack into one workspace, one bill and one credit balance."
        />

        <div className="mt-16 space-y-8 lg:space-y-12">
          {[first, second].map((feature, i) => (
            <Reveal key={feature.title} delay={i * 0.05}>
              <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
                <div className={cn(i % 2 === 1 && "lg:order-2")}>
                  <VisualPanel kind={feature.visual} />
                </div>
                <div className={cn("lg:px-2", i % 2 === 1 && "lg:order-1")}>
                  <div className="mb-4 flex items-center gap-3">
                    <span className={cn("grid h-10 w-10 place-items-center rounded-xl border", feature.tone)}>
                      <feature.icon className="h-5 w-5" />
                    </span>
                    <span className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-slate-400">
                      0{i + 1} — {feature.category}
                    </span>
                  </div>
                  <h3 className="font-display text-[28px] font-medium leading-[1.06] tracking-[-0.035em] text-[#1f2a47] sm:text-[36px]">
                    {feature.title}
                  </h3>
                  <p className="mt-3 max-w-md text-[14px] leading-relaxed text-slate-500">{feature.description}</p>
                  <ul className="mt-6 grid gap-2 sm:grid-cols-2">
                    {feature.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-[12px] text-slate-600">
                        <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#3f7bf7]/[0.09]">
                          <Check className="h-2.5 w-2.5 text-[#187adc]" />
                        </span>
                        {point}
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/signup"
                    className="mt-6 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#187adc] transition-colors hover:text-[#1f2a47]"
                  >
                    Learn more <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </Reveal>
          ))}
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {rest.map((feature, i) => (
            <Reveal key={feature.title} delay={i * 0.05}>
              <article className="group h-full rounded-[26px] border border-black/[0.06] bg-white p-6 transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_30px_70px_-46px_rgba(31,42,71,0.5)]">
                <div className="flex items-start justify-between gap-4">
                  <span className={cn("grid h-10 w-10 place-items-center rounded-xl border", feature.tone)}>
                    <feature.icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-[9px] uppercase tracking-[0.18em] text-slate-400">
                    {feature.category}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-[21px] font-medium tracking-[-0.03em] text-[#1f2a47]">
                  {feature.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-slate-500">{feature.description}</p>
                <div className="mt-5 rounded-xl border border-black/[0.05] bg-[#f9fafb] p-3">
                  <FeatureVisual kind={feature.visual} />
                </div>
                <ul className="mt-4 space-y-1.5">
                  {feature.points.map((point) => (
                    <li key={point} className="flex items-start gap-2 text-[11px] text-slate-500">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-[#22c55e]" />
                      {point}
                    </li>
                  ))}
                </ul>
              </article>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.08}>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3 rounded-[26px] border border-black/[0.06] bg-white px-6 py-5">
            <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-slate-400">Works with</span>
            {["OpenAI", "Brevo", "Gmail", "Stripe", "Webhooks", "HTTP APIs"].map((tool) => (
              <span
                key={tool}
                className="rounded-full border border-black/[0.07] bg-[#f9fafb] px-3 py-1 font-mono text-[10px] text-slate-500"
              >
                {tool}
              </span>
            ))}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
