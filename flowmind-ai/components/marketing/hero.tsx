"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  CheckCircle2,
  CircleDot,
  GitBranch,
  Mail,
  Play,
  Sparkles,
  Star,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { braidEase } from "./reveal";

const fadeUp = {
  hidden: { opacity: 0, y: 24 },
  show: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.7, delay: i * 0.07, ease: braidEase },
  }),
};

const avatars = [
  { initials: "MC", color: "from-[#187adc] to-[#3f7bf7]" },
  { initials: "DP", color: "from-[#8383eb] to-[#5f6ff0]" },
  { initials: "SR", color: "from-[#ff5d2c] to-[#ff8a5c]" },
  { initials: "LO", color: "from-[#22c55e] to-[#14b8a6]" },
];

const tones = {
  blue: {
    icon: "border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.07] text-[#187adc]",
    card: "border-[#3f7bf7]/20",
  },
  violet: {
    icon: "border-[#8383eb]/20 bg-[#8383eb]/[0.09] text-[#5f5fd0]",
    card: "border-[#8383eb]/22",
  },
  orange: {
    icon: "border-[#ff5d2c]/20 bg-[#ff5d2c]/[0.08] text-[#e6491b]",
    card: "border-[#ff5d2c]/22",
  },
  green: {
    icon: "border-[#22c55e]/22 bg-[#22c55e]/[0.09] text-[#149447]",
    card: "border-[#22c55e]/22",
  },
  slate: {
    icon: "border-black/[0.07] bg-black/[0.03] text-slate-600",
    card: "border-black/[0.07]",
  },
} as const;

function MiniNode({
  className,
  icon: Icon,
  title,
  subtitle,
  tone = "blue",
  delay = 0,
}: {
  className?: string;
  icon: typeof Bot;
  title: string;
  subtitle: string;
  tone?: keyof typeof tones;
  delay?: number;
}) {
  const t = tones[tone];
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.55, delay, ease: braidEase }}
      className={cn(
        "absolute w-[168px] rounded-2xl border bg-white/95 p-3 shadow-[0_18px_40px_-26px_rgba(16,24,40,0.5)] backdrop-blur",
        t.card,
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span className={cn("grid h-7 w-7 place-items-center rounded-lg border", t.icon)}>
          <Icon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold text-[#1f2a47]">{title}</p>
          <p className="truncate text-[9px] text-slate-500">{subtitle}</p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-1">
        <span className="h-1 w-1 rounded-full bg-[#22c55e]" />
        <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-[#149447]">Ready</span>
        <span className="ml-auto rounded-full border border-black/[0.06] bg-[#f9fafb] px-1.5 py-0.5 font-mono text-[8px] text-slate-500">
          5 cr
        </span>
      </div>
    </motion.div>
  );
}

function ProductMockup() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 44, rotateX: 5 }}
      animate={{ opacity: 1, y: 0, rotateX: 0 }}
      transition={{ duration: 1, delay: 0.32, ease: braidEase }}
      className="relative mx-auto mt-14 w-full max-w-5xl [perspective:1600px]"
    >
      <div className="absolute -inset-x-8 -bottom-10 -top-6 -z-10 rounded-[3rem] bg-[radial-gradient(60%_70%_at_50%_30%,rgba(63,123,247,0.22),transparent_70%)] blur-2xl" />
      <div className="overflow-hidden rounded-[26px] border border-black/[0.07] bg-white shadow-[0_2px_6px_rgba(16,24,40,0.05),0_60px_120px_-60px_rgba(16,24,40,0.5)]">
        {/* Browser chrome */}
        <div className="flex items-center gap-2 border-b border-black/[0.05] bg-[#fbfbfc] px-4 py-2.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ff5d2c]/55" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#f5b73d]/70" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#22c55e]/60" />
          <div className="ml-3 flex h-6 min-w-0 items-center rounded-md border border-black/[0.05] bg-white px-3 font-mono text-[9px] text-slate-400">
            <span className="truncate">app.ai-automation-services.io/workspaces/acme/workflows/lead-qualifier</span>
          </div>
          <span className="ml-auto hidden items-center gap-1.5 rounded-full border border-[#22c55e]/25 bg-[#22c55e]/[0.08] px-2 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#149447] sm:flex">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22c55e]" />
            Live
          </span>
        </div>

        <div className="flex">
          {/* Sidebar */}
          <div className="hidden w-40 shrink-0 border-r border-black/[0.05] bg-[#fbfbfc] p-3 md:block">
            <div className="mb-3 flex items-center gap-1.5 px-1">
              <span className="grid h-5 w-5 place-items-center rounded-md bg-[linear-gradient(135deg,#187adc,#8383eb)]">
                <Sparkles className="h-2.5 w-2.5 text-white" />
              </span>
              <span className="text-[10px] font-semibold text-[#1f2a47]">Acme Growth</span>
            </div>
            {["Overview", "Workflows", "Chatbots", "Email", "CRM", "AI Agents"].map((item, i) => (
              <div
                key={item}
                className={cn(
                  "mb-0.5 flex items-center gap-2 rounded-md px-2 py-1.5 text-[9px]",
                  i === 1 ? "bg-[#3f7bf7]/[0.09] font-medium text-[#1f2a47]" : "text-slate-500",
                )}
              >
                <span className={cn("h-1.5 w-1.5 rounded-sm", i === 1 ? "bg-[#3f7bf7]" : "bg-slate-300")} />
                {item}
              </div>
            ))}
            <div className="mt-4 rounded-lg border border-black/[0.06] bg-white p-2">
              <div className="flex items-center justify-between font-mono text-[8px] uppercase tracking-[0.08em] text-slate-500">
                <span>Credits</span>
                <span className="text-[#187adc]">3,158 left</span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full w-[68%] rounded-full bg-[linear-gradient(90deg,#187adc,#8383eb)]" />
              </div>
            </div>
          </div>

          {/* Canvas */}
          <div className="relative h-[300px] flex-1 overflow-hidden bg-[radial-gradient(circle_at_50%_0%,rgba(63,123,247,.08),transparent_62%)] sm:h-[380px]">
            <div className="absolute inset-0 dot-grid opacity-30" />
            <svg className="absolute inset-0 hidden h-full w-full sm:block" aria-hidden>
              <defs>
                <linearGradient id="hero-edge" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#3f7bf7" stopOpacity=".55" />
                  <stop offset="100%" stopColor="#8383eb" stopOpacity=".55" />
                </linearGradient>
              </defs>
              <path d="M175 112 C 220 112, 225 112, 260 112" stroke="url(#hero-edge)" strokeWidth="1.5" fill="none" />
              <path d="M428 112 C 470 112, 470 112, 500 112" stroke="url(#hero-edge)" strokeWidth="1.5" fill="none" />
              <path d="M668 112 C 700 112, 700 70, 735 70" stroke="url(#hero-edge)" strokeWidth="1.5" fill="none" />
              <path d="M668 112 C 700 112, 700 190, 735 190" stroke="url(#hero-edge)" strokeWidth="1.5" fill="none" />
              <circle r="2.5" fill="#3f7bf7">
                <animateMotion dur="3s" repeatCount="indefinite" path="M175 112 C 220 112, 225 112, 260 112" />
              </circle>
              <circle r="2.5" fill="#8383eb">
                <animateMotion dur="3s" repeatCount="indefinite" path="M428 112 C 470 112, 470 112, 500 112" />
              </circle>
            </svg>

            <MiniNode icon={Zap} title="New lead webhook" subtitle="Trigger · POST" tone="blue" className="left-[8px] top-[66px] hidden sm:block" delay={0.55} />
            <MiniNode icon={Bot} title="Score & summarize" subtitle="AI · GPT-4o mini" tone="violet" className="left-[258px] top-[66px] hidden sm:block" delay={0.67} />
            <MiniNode icon={GitBranch} title="Score ≥ 70?" subtitle="Condition" tone="orange" className="left-[498px] top-[66px] hidden sm:block" delay={0.79} />
            <MiniNode icon={CircleDot} title="Add to CRM" subtitle="Action · Contact" tone="green" className="right-[10px] top-[24px] hidden sm:block" delay={0.91} />
            <MiniNode icon={Mail} title="Send intro" subtitle="Action · Brevo" tone="blue" className="right-[10px] top-[148px] hidden sm:block" delay={1.03} />

            {/* Mobile stacked flow */}
            <div className="space-y-1.5 p-4 sm:hidden">
              {[
                { icon: Zap, title: "New lead webhook", sub: "Trigger · POST", tone: "blue" as const },
                { icon: Bot, title: "Score & summarize", sub: "AI · GPT-4o mini", tone: "violet" as const },
                { icon: GitBranch, title: "Score ≥ 70?", sub: "Condition", tone: "orange" as const },
                { icon: CircleDot, title: "Add to CRM", sub: "Action · Contact", tone: "green" as const },
                { icon: Mail, title: "Send intro", sub: "Action · Brevo", tone: "blue" as const },
              ].map((node) => (
                <div key={node.title} className="flex items-center gap-2 rounded-xl border border-black/[0.06] bg-white/90 px-3 py-2 shadow-sm">
                  <span className={cn("grid h-7 w-7 place-items-center rounded-lg border", tones[node.tone].icon)}>
                    <node.icon className="h-3.5 w-3.5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-semibold text-[#1f2a47]">{node.title}</p>
                    <p className="truncate text-[9px] text-slate-500">{node.sub}</p>
                  </div>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
                </div>
              ))}
            </div>

            <div className="absolute bottom-3 left-3 hidden items-center gap-2 rounded-lg border border-black/[0.06] bg-white/85 px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-slate-500 backdrop-blur sm:flex">
              <span className="flex items-center gap-1 text-[#149447]">
                <CheckCircle2 className="h-2.5 w-2.5" /> 98.4% success
              </span>
              <span className="text-slate-300">|</span>
              <span>1,284 runs</span>
            </div>
            <div className="absolute bottom-3 right-3 hidden items-center gap-1.5 rounded-lg border border-[#3f7bf7]/25 bg-[#3f7bf7]/[0.08] px-2.5 py-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-[#187adc] backdrop-blur sm:flex">
              <Play className="h-2.5 w-2.5" /> Run workflow
            </div>
          </div>
        </div>
      </div>

      {/* Floating stat cards */}
      <motion.div
        animate={{ y: [0, -8, 0] }}
        transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
        className="absolute -left-6 top-28 hidden w-40 rounded-2xl border border-black/[0.06] bg-white/95 p-3 shadow-[0_24px_50px_-30px_rgba(16,24,40,0.55)] backdrop-blur-xl lg:block"
      >
        <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500">Hours saved / mo</p>
        <p className="mt-1 font-display text-xl font-semibold text-[#1f2a47]">248</p>
        <div className="mt-1 flex items-center gap-1 text-[9px] text-[#149447]">
          <ArrowRight className="h-2.5 w-2.5 -rotate-45" /> 18% vs last month
        </div>
      </motion.div>
      <motion.div
        animate={{ y: [0, 8, 0] }}
        transition={{ duration: 8, repeat: Infinity, ease: "easeInOut", delay: 0.5 }}
        className="absolute -right-6 top-44 hidden w-44 rounded-2xl border border-black/[0.06] bg-white/95 p-3 shadow-[0_24px_50px_-30px_rgba(16,24,40,0.55)] backdrop-blur-xl lg:block"
      >
        <div className="flex items-center justify-between">
          <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500">Emails sent</p>
          <Mail className="h-3 w-3 text-[#3f7bf7]" />
        </div>
        <p className="mt-1 font-display text-xl font-semibold text-[#1f2a47]">42,680</p>
        <div className="mt-1 flex items-end gap-0.5">
          {[30, 45, 38, 62, 55, 74, 88, 70, 92].map((h, i) => (
            <span
              key={i}
              className="w-1.5 rounded-sm bg-[linear-gradient(to_top,rgba(63,123,247,0.35),#3f7bf7)]"
              style={{ height: `${h / 4}px` }}
            />
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

export function Hero() {
  return (
    <section className="braid-hero-bg relative overflow-hidden pb-24 pt-32 sm:pb-28 sm:pt-40">
      <div className="absolute inset-0 -z-10 soft-grid opacity-70" />
      <div className="absolute left-1/2 top-0 -z-10 h-[560px] w-[940px] -translate-x-1/2 rounded-full bg-[#3f7bf7]/[0.07] blur-3xl" />

      <div className="container relative">
        <motion.div custom={0} variants={fadeUp} initial="hidden" animate="show" className="flex justify-center">
          <span className="braid-chip">
            <span className="flex h-1.5 w-1.5 rounded-full bg-[#3f7bf7] shadow-[0_0_0_4px_rgba(63,123,247,0.14)]" />
            AI Automation 2.0 · coming soon
          </span>
        </motion.div>

        <motion.h1
          custom={1}
          variants={fadeUp}
          initial="hidden"
          animate="show"
          className="text-balance mx-auto mt-7 max-w-[1020px] text-center font-display text-[42px] font-medium leading-[0.98] tracking-[-0.045em] text-[#1f2a47] sm:text-[64px] lg:text-[82px]"
        >
          AI automation that
          <br className="hidden sm:block" /> learns your workflow
        </motion.h1>

        <motion.p
          custom={2}
          variants={fadeUp}
          initial="hidden"
          animate="show"
          className="mx-auto mt-7 max-w-[760px] text-balance text-center font-mono text-[11px] font-medium uppercase leading-[1.9] tracking-[0.12em] text-slate-500 sm:text-[12.5px]"
        >
          Streamline leads, support and follow-ups with one intelligent workspace — built for teams
          that would rather ship than stitch tools together.
        </motion.p>

        <motion.div
          custom={3}
          variants={fadeUp}
          initial="hidden"
          animate="show"
          className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
        >
          <Button asChild size="lg" className="group w-full px-7 sm:w-auto">
            <Link href="/signup">
              Get started — 1,000 credits
              <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </Button>
          <Button asChild size="lg" variant="secondary" className="w-full px-7 sm:w-auto">
            <Link href="#builder">
              <Play className="h-4 w-4" />
              See it in action
            </Link>
          </Button>
        </motion.div>

        <motion.div
          custom={4}
          variants={fadeUp}
          initial="hidden"
          animate="show"
          className="mt-8 flex flex-col items-center gap-3 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500 sm:flex-row sm:justify-center"
        >
          <div className="flex items-center gap-2.5">
            <div className="flex -space-x-2">
              {avatars.map((a) => (
                <span
                  key={a.initials}
                  className={cn(
                    "grid h-7 w-7 place-items-center rounded-full border-2 border-white bg-gradient-to-br text-[9px] font-semibold text-white shadow-sm",
                    a.color,
                  )}
                >
                  {a.initials}
                </span>
              ))}
            </div>
            <span>2,400+ teams automating</span>
          </div>
          <span className="hidden h-3 w-px bg-slate-200 sm:block" />
          <div className="flex items-center gap-1.5">
            <span className="flex items-center">
              {[0, 1, 2, 3, 4].map((i) => (
                <Star key={i} className="h-3 w-3 fill-[#f5b73d] text-[#f5b73d]" />
              ))}
            </span>
            <span>4.9/5 · no credit card</span>
          </div>
        </motion.div>

        <ProductMockup />
      </div>
    </section>
  );
}
