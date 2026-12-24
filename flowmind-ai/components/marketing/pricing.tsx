"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, Check, Sparkles } from "lucide-react";
import { PLAN_LIST } from "@/lib/plans";
import { Button } from "@/components/ui/button";
import { SectionHeading } from "./section-heading";
import { cn } from "@/lib/utils";

const planKickers: Record<string, string> = {
  free: "Starter plan",
  pro: "Professional plan",
  business: "Business plan",
};

export function Pricing() {
  const [annual, setAnnual] = useState(false);

  return (
    <section id="pricing" className="relative bg-white py-24 sm:py-28">
      <div className="absolute right-0 top-1/4 -z-0 h-[420px] w-[420px] rounded-full bg-[#8383eb]/[0.07] blur-3xl" />
      <div className="container relative">
        <SectionHeading
          kicker="Pricing"
          title={
            <>
              Simple pricing built for{" "}
              <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">growth</span>
            </>
          }
          description="Start with the tools you need and scale as your team grows. Every plan includes the full builder, CRM and analytics."
        />

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <span
            className={cn(
              "font-mono text-[10px] uppercase tracking-[0.14em] transition-colors",
              !annual ? "text-[#1f2a47]" : "text-slate-400",
            )}
          >
            Monthly
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={annual}
            aria-label="Toggle annual billing"
            onClick={() => setAnnual((v) => !v)}
            className={cn(
              "relative h-6 w-11 rounded-full border transition-colors duration-300",
              annual ? "border-[#3f7bf7]/30 bg-[#3f7bf7]" : "border-black/[0.08] bg-black/[0.08]",
            )}
          >
            <span
              className={cn(
                "absolute top-0.5 rounded-full bg-white shadow transition-all duration-300",
                annual ? "left-[22px]" : "left-0.5",
              )}
              style={{ height: 18, width: 18 }}
            />
          </button>
          <span
            className={cn(
              "font-mono text-[10px] uppercase tracking-[0.14em] transition-colors",
              annual ? "text-[#1f2a47]" : "text-slate-400",
            )}
          >
            Annual
          </span>
          <span className="rounded-full border border-[#22c55e]/20 bg-[#22c55e]/[0.08] px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-[#149447]">
            Save 20%
          </span>
        </div>

        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          {PLAN_LIST.map((plan, index) => {
            const price = annual ? Math.round(plan.price * 0.8) : plan.price;
            const dark = plan.highlighted;
            return (
              <motion.div
                key={plan.id}
                initial={{ opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-60px" }}
                transition={{ duration: 0.6, delay: index * 0.08, ease: [0.44, 0, 0.56, 1] }}
                className={cn(
                  "relative flex flex-col rounded-[28px] border p-6 sm:p-7",
                  dark
                    ? "braid-navy-surface border-transparent text-white shadow-[0_40px_90px_-50px_rgba(31,42,71,0.8)]"
                    : "border-black/[0.06] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04),0_24px_60px_-46px_rgba(16,24,40,0.4)]",
                )}
              >
                {dark && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2">
                    <div className="flex items-center gap-1 rounded-full bg-[linear-gradient(90deg,#187adc,#8383eb,#388ce0)] px-3 py-1 font-mono text-[9px] font-semibold uppercase tracking-[0.14em] text-white shadow-[inset_0_0_22px_2px_rgba(255,255,255,0.35)]">
                      <Sparkles className="h-2.5 w-2.5" /> Most popular
                    </div>
                  </div>
                )}
                <div className="flex items-baseline justify-between">
                  <h3 className={cn("font-display text-lg font-semibold", dark ? "text-white" : "text-[#1f2a47]")}>
                    {plan.name}
                  </h3>
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 font-mono text-[8px] uppercase tracking-[0.14em]",
                      dark ? "border-black/[0.1] bg-white/10 text-slate-500" : "border-black/[0.07] bg-[#f9fafb] text-slate-500",
                    )}
                  >
                    {planKickers[plan.id] ?? "Plan"}
                  </span>
                </div>
                <p className={cn("mt-1 min-h-[36px] text-xs leading-relaxed", dark ? "text-slate-500" : "text-slate-500")}>
                  {plan.tagline}
                </p>
                <div className="mt-5 flex items-end gap-1.5">
                  <span className={cn("font-display text-[44px] font-medium leading-none tracking-[-0.05em]", dark ? "text-white" : "text-[#1f2a47]")}>
                    ${price}
                  </span>
                  <span className={cn("pb-1 font-mono text-[10px] uppercase tracking-[0.12em]", dark ? "text-slate-400" : "text-slate-500")}>
                    / per month
                  </span>
                </div>
                <p className={cn("mt-2 h-4 font-mono text-[9px] uppercase tracking-[0.1em]", dark ? "text-slate-400" : "text-slate-400")}>
                  {annual && plan.price > 0
                    ? `$${price * 12} billed annually`
                    : plan.price === 0
                      ? "Free forever"
                      : "Billed monthly"}
                </p>
                <Button
                  asChild
                  variant={dark ? "default" : "outline"}
                  className={cn("mt-5 w-full", !dark && "border-black/[0.1] bg-white")}
                >
                  <Link href={`/signup?plan=${plan.id}`}>
                    {plan.cta} <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                </Button>
                <ul className={cn("mt-6 space-y-2.5 border-t pt-5", dark ? "border-black/[0.08]" : "border-black/[0.06]")}>
                  {plan.features.map((feature) => (
                    <li
                      key={feature}
                      className={cn("flex items-start gap-2 text-[12px]", dark ? "text-slate-500" : "text-slate-500")}
                    >
                      <span
                        className={cn(
                          "mt-0.5 grid h-3.5 w-3.5 shrink-0 place-items-center rounded-full",
                          dark ? "bg-white/10" : "bg-[#3f7bf7]/[0.09]",
                        )}
                      >
                        <Check className={cn("h-2 w-2", dark ? "text-white" : "text-[#187adc]")} />
                      </span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </motion.div>
            );
          })}
        </div>

        <p className="mt-8 text-center font-mono text-[10px] uppercase leading-[1.8] tracking-[0.1em] text-slate-400">
          All prices in USD · credits reset each billing period · need a custom setup or credit pool?{" "}
          <a href="mailto:sales@ai-automation-services.io" className="text-[#187adc] hover:text-[#1f2a47]">
            Talk to sales →
          </a>
        </p>
      </div>
    </section>
  );
}
