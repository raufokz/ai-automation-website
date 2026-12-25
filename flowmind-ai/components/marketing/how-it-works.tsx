"use client";

import Link from "next/link";
import { ArrowUpRight, BrainCircuit, PlugZap, Rocket } from "lucide-react";
import { SectionHeading } from "./section-heading";
import { Reveal } from "./reveal";

const steps = [
  {
    number: "01",
    icon: PlugZap,
    title: "Connect your stack",
    description:
      "Add a free Groq or Gemini key, connect any mailbox for email, and Stripe for billing. Webhooks and HTTP requests link everything else.",
    detail: "~3 minutes",
  },
  {
    number: "02",
    icon: BrainCircuit,
    title: "Build or pick a workflow",
    description:
      "Start from a template or drag your own canvas. Train a chatbot on your docs, set up AI lead scoring and send your first campaign.",
    detail: "~10 minutes",
  },
  {
    number: "03",
    icon: Rocket,
    title: "Turn it on and watch it run",
    description:
      "Activate workflows, embed your chatbot and launch campaigns. Every run, message and credit is tracked in real time.",
    detail: "Forever after",
  },
];

export function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-[#f2f3f5] py-24 sm:py-28">
      <div className="container">
        <SectionHeading
          kicker="How it works"
          title={
            <>
              Start building smarter with{" "}
              <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">AI</span>
            </>
          }
          description="No implementation partner. No six-week onboarding. AI Automation is designed to be self-serve from the first minute."
        />
        <div className="relative mt-14 grid gap-4 md:grid-cols-3">
          <div className="absolute left-[16%] right-[16%] top-[58px] hidden h-px bg-[linear-gradient(90deg,transparent,rgba(63,123,247,0.4),transparent)] md:block" />
          {steps.map((step, index) => (
            <Reveal key={step.number} delay={index * 0.1}>
              <div className="relative h-full rounded-[26px] border border-black/[0.06] bg-white p-6 transition-transform duration-500 hover:-translate-y-1">
                <div className="flex items-center justify-between">
                  <div className="relative z-10 grid h-11 w-11 place-items-center rounded-xl border border-[#3f7bf7]/15 bg-[#3f7bf7]/[0.06]">
                    <step.icon className="h-5 w-5 text-[#187adc]" />
                  </div>
                  <span className="font-display text-4xl font-medium tracking-[-0.05em] text-black/[0.08]">
                    {step.number}
                  </span>
                </div>
                <h3 className="mt-5 font-display text-lg font-semibold tracking-[-0.02em] text-[#1f2a47]">
                  {step.title}
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-slate-500">{step.description}</p>
                <div className="mt-4 flex items-center justify-between border-t border-black/[0.05] pt-3 font-mono text-[10px] uppercase tracking-[0.12em]">
                  <span className="text-slate-500">{step.detail}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 text-[#3f7bf7]" />
                </div>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.1}>
          <div className="mt-10 flex flex-col items-center justify-center gap-2 rounded-[26px] border border-dashed border-black/[0.12] bg-white/60 px-6 py-5 text-center sm:flex-row sm:gap-4">
            <p className="text-sm text-slate-500">
              Not sure where to start? The <span className="font-medium text-[#1f2a47]">Free plan</span> includes 1,000
              credits and 3 workflows.
            </p>
            <Link
              href="/signup"
              className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#187adc] transition-colors hover:text-[#1f2a47]"
            >
              Create your workspace →
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
