"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  Bot,
  Check,
  CircleDot,
  GitBranch,
  Mail,
  Play,
  RefreshCw,
  Save,
  Terminal,
  Timer,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "./section-heading";
import { Reveal } from "./reveal";
import { cn } from "@/lib/utils";

const benefits = [
  "Drag-and-drop canvas with 21 node types",
  "Test runs with per-step logs and credit cost",
  "Branch on AI output, contact data or HTTP responses",
  "Workflows and run history saved to your database",
  "Retries, delays and error handling built in",
];

const nodes = [
  { icon: Zap, title: "Trigger", subtitle: "Webhook · Form · Schedule", x: "left-4", y: "top-6", tone: "blue" },
  { icon: Bot, title: "AI prompt", subtitle: "GPT-4o mini · 5 credits", x: "left-[30%]", y: "top-[118px]", tone: "violet" },
  { icon: GitBranch, title: "Condition", subtitle: "Score ≥ 70", x: "left-[55%]", y: "top-6", tone: "orange" },
  { icon: Mail, title: "Send email", subtitle: "Brevo · hot lead", x: "right-4", y: "top-[118px]", tone: "blue" },
  { icon: CircleDot, title: "Add CRM contact", subtitle: "Stage: Qualified", x: "right-[18%]", y: "top-[224px]", tone: "green" },
];

const tones: Record<string, string> = {
  blue: "border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.05] text-[#187adc]",
  violet: "border-[#8383eb]/20 bg-[#8383eb]/[0.06] text-[#5f5fd0]",
  orange: "border-[#ff5d2c]/20 bg-[#ff5d2c]/[0.05] text-[#e6491b]",
  green: "border-[#22c55e]/20 bg-[#22c55e]/[0.06] text-[#149447]",
};

export function WorkflowSpotlight() {
  return (
    <section id="builder" className="relative overflow-hidden border-y border-black/[0.06] bg-[#f1efee] py-24 sm:py-28">
      <div className="absolute -left-20 top-1/4 -z-0 h-[420px] w-[420px] rounded-full bg-[#3f7bf7]/[0.07] blur-3xl" />
      <div className="container relative">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <SectionHeading
              align="left"
              kicker="Visual workflow builder"
              title={
                <>
                  Your entire stack, wired together in{" "}
                  <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">
                    minutes
                  </span>
                </>
              }
              description="The AI Automation canvas makes complex automations feel simple. Start from a trigger, add AI, branch on the result and connect your CRM, email and any HTTP API — all without code."
            />
            <ul className="mt-7 space-y-3">
              {benefits.map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5 text-sm text-slate-600">
                  <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[#22c55e]/[0.12]">
                    <Check className="h-2.5 w-2.5 text-[#149447]" />
                  </span>
                  {benefit}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild className="group">
                <Link href="/signup">
                  Build your first workflow{" "}
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              </Button>
              <Button asChild variant="secondary">
                <Link href="#pricing">See pricing</Link>
              </Button>
            </div>
            <p className="mt-3 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
              Every AI node shows its credit cost before you run it.
            </p>
          </div>

          <Reveal delay={0.08}>
            <div className="relative">
              <div className="absolute -inset-5 -z-10 rounded-[2.5rem] bg-[radial-gradient(60%_60%_at_50%_20%,rgba(63,123,247,0.18),transparent_70%)] blur-2xl" />
              <div className="overflow-hidden rounded-[26px] border border-black/[0.07] bg-white shadow-[0_2px_6px_rgba(16,24,40,0.05),0_50px_100px_-60px_rgba(16,24,40,0.5)]">
                <div className="flex items-center justify-between border-b border-black/[0.05] bg-[#fbfbfc] px-3 py-2">
                  <div className="flex items-center gap-2 font-mono text-[9px] text-slate-500">
                    <span className="flex items-center gap-1 rounded-full border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.06] px-2 py-0.5 text-[#187adc]">
                      <CircleDot className="h-2.5 w-2.5" /> Inbound Lead Qualifier
                    </span>
                    <span className="hidden sm:inline">Draft saved 12s ago</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className="rounded-md border border-black/[0.06] bg-white p-1 text-slate-500">
                      <Save className="h-2.5 w-2.5" />
                    </span>
                    <span className="flex items-center gap-1 rounded-full bg-[#1f2a47] px-2 py-1 font-mono text-[8px] uppercase tracking-[0.1em] text-white">
                      <Play className="h-2.5 w-2.5" /> Run
                    </span>
                  </div>
                </div>

                <div className="relative h-[330px] overflow-hidden bg-[radial-gradient(circle_at_50%_0%,rgba(63,123,247,.06),transparent_60%)]">
                  <div className="absolute inset-0 dot-grid opacity-25" />
                  <svg className="absolute inset-0 h-full w-full" aria-hidden>
                    <defs>
                      <linearGradient id="spot" x1="0" y1="0" x2="1" y2="0">
                        <stop offset="0%" stopColor="#3f7bf7" stopOpacity=".55" />
                        <stop offset="100%" stopColor="#8383eb" stopOpacity=".55" />
                      </linearGradient>
                    </defs>
                    <path d="M130 52 C 190 52, 175 144, 230 144" stroke="url(#spot)" strokeWidth="1.5" fill="none" />
                    <path d="M368 144 C 410 144, 405 52, 440 52" stroke="url(#spot)" strokeWidth="1.5" fill="none" />
                    <path d="M368 144 C 420 144, 430 144, 500 144" stroke="url(#spot)" strokeWidth="1.5" fill="none" />
                    <path d="M640 52 C 690 52, 680 252, 720 252" stroke="url(#spot)" strokeWidth="1.5" fill="none" />
                    <circle r="3" fill="#3f7bf7">
                      <animateMotion dur="2.8s" repeatCount="indefinite" path="M130 52 C 190 52, 175 144, 230 144" />
                    </circle>
                    <circle r="3" fill="#8383eb">
                      <animateMotion dur="3.4s" repeatCount="indefinite" path="M368 144 C 420 144, 430 144, 500 144" />
                    </circle>
                  </svg>

                  {nodes.map((node, i) => (
                    <motion.div
                      key={node.title}
                      initial={{ opacity: 0, scale: 0.92 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true }}
                      transition={{ delay: 0.15 + i * 0.09 }}
                      className={cn(
                        "absolute w-[152px] rounded-xl border bg-white/95 p-2.5 shadow-[0_16px_36px_-24px_rgba(16,24,40,0.5)] backdrop-blur",
                        tones[node.tone],
                        node.x,
                        node.y,
                      )}
                    >
                      <div className="flex items-center gap-1.5">
                        <span className="grid h-6 w-6 place-items-center rounded-md bg-black/[0.04]">
                          <node.icon className="h-3 w-3" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[10px] font-semibold text-[#1f2a47]">{node.title}</p>
                          <p className="truncate text-[8px] text-slate-500">{node.subtitle}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-1 border-t border-black/[0.05] pt-1.5 font-mono text-[8px] uppercase tracking-[0.08em] text-slate-500">
                        <span className="h-1 w-1 rounded-full bg-[#22c55e]" /> Ready
                        <span className="ml-auto">0.4s</span>
                      </div>
                    </motion.div>
                  ))}
                </div>

                <div className="border-t border-black/[0.05] bg-[#fbfbfc] p-3">
                  <div className="mb-2 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">
                    <span className="flex items-center gap-1">
                      <Terminal className="h-2.5 w-2.5" /> Execution log
                    </span>
                    <span className="flex items-center gap-1 text-[#149447]">
                      <RefreshCw className="h-2.5 w-2.5" /> Run #1284 · success
                    </span>
                  </div>
                  <div className="space-y-1 font-mono text-[9px]">
                    {[
                      ["Trigger", "Lead received from webhook", "success", "12ms"],
                      ["AI prompt", "Score 92 · tier: enterprise", "success", "1.4s"],
                      ["Condition", "Score ≥ 70 → true", "success", "2ms"],
                      ["Add CRM contact", "Created Northstar Analytics", "success", "220ms"],
                    ].map(([node, message, status, time]) => (
                      <div key={node as string} className="flex items-center gap-2 rounded-md bg-white px-2 py-1">
                        <span className="w-16 shrink-0 text-slate-500">{node}</span>
                        <span className="flex-1 truncate text-slate-700">{message}</span>
                        <span className="text-[#149447]">{status}</span>
                        <span className="w-8 text-right text-slate-400">{time}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex items-center justify-between rounded-md border border-[#3f7bf7]/15 bg-[#3f7bf7]/[0.05] px-2 py-1 font-mono text-[9px]">
                    <span className="text-[#187adc]">This run used 5 credits</span>
                    <span className="text-slate-500">3,158 remaining</span>
                  </div>
                </div>
              </div>

              <div className="absolute -bottom-5 -right-3 hidden items-center gap-2 rounded-2xl border border-black/[0.07] bg-white/95 px-3 py-2 font-mono text-[9px] uppercase tracking-[0.1em] shadow-[0_20px_45px_-30px_rgba(16,24,40,0.6)] backdrop-blur sm:flex">
                <Timer className="h-3 w-3 text-[#3f7bf7]" />
                <span className="text-slate-500">Average run</span>
                <span className="font-semibold text-[#1f2a47]">1.9s</span>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
