"use client";

import { motion } from "framer-motion";
import { Quote, Star } from "lucide-react";
import { SectionHeading } from "./section-heading";
import { cn } from "@/lib/utils";

const testimonials = [
  {
    quote:
      "We replaced three tools and a part-time ops contractor with AI Automation. The lead qualifier alone paid for the year in six weeks.",
    name: "Priya Nair",
    role: "VP Revenue Operations",
    company: "Northstar Analytics",
    initials: "PN",
    tone: "from-[#187adc] to-[#3f7bf7]",
    metric: "6 weeks to ROI",
  },
  {
    quote:
      "The chatbot builder is the first one our support team actually trusts. Uploading our docs took ten minutes and answers cite the source.",
    name: "Marcus Webb",
    role: "Head of Support",
    company: "Harborline Logistics",
    initials: "MW",
    tone: "from-[#ff5d2c] to-[#ff8a5c]",
    metric: "62% tickets deflected",
  },
  {
    quote:
      "Finally, automation our marketing team can run without engineering. Sequences, CRM and AI scoring in one place is a game changer.",
    name: "Elena Rossi",
    role: "Growth Lead",
    company: "Lumen Labs",
    initials: "ER",
    tone: "from-[#8383eb] to-[#5f6ff0]",
    metric: "3.1× pipeline",
  },
];

export function Testimonials() {
  return (
    <section id="testimonials" className="bg-[#f9fafb] py-24 sm:py-28">
      <div className="container">
        <SectionHeading
          kicker="Testimonials"
          title={
            <>
              Trusted by growing{" "}
              <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">
                businesses
              </span>
            </>
          }
          description="From two-person startups to 200-person revenue teams — here is what happens when the busywork disappears."
        />

        <div className="mt-14 grid gap-4 lg:grid-cols-3">
          <motion.figure
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.6, ease: [0.44, 0, 0.56, 1] }}
            className="flex flex-col rounded-[28px] border border-black/[0.06] bg-[#f1efee] p-7 sm:p-9 lg:col-span-2"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star key={i} className="h-4 w-4 fill-[#f5b73d] text-[#f5b73d]" />
                ))}
              </div>
              <Quote className="h-7 w-7 text-[#1f2a47]/15" />
            </div>
            <blockquote className="mt-6 max-w-3xl font-display text-[22px] font-medium leading-[1.32] tracking-[-0.03em] text-[#1f2a47] sm:text-[28px]">
              “{testimonials[0].quote}”
            </blockquote>
            <div className="mt-auto flex items-center gap-3 border-t border-black/[0.07] pt-5">
              <span className={cn("grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br text-[11px] font-semibold text-white", testimonials[0].tone)}>
                {testimonials[0].initials}
              </span>
              <div>
                <p className="text-sm font-semibold text-[#1f2a47]">{testimonials[0].name}</p>
                <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  {testimonials[0].role} · {testimonials[0].company}
                </p>
              </div>
              <span className="ml-auto shrink-0 rounded-full border border-[#22c55e]/20 bg-[#22c55e]/[0.08] px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#149447]">
                {testimonials[0].metric}
              </span>
            </div>
          </motion.figure>

          <motion.figure
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.6, delay: 0.08, ease: [0.44, 0, 0.56, 1] }}
            className="braid-navy-surface flex flex-col rounded-[28px] p-7 text-white"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star key={i} className="h-3.5 w-3.5 fill-[#f5b73d] text-[#f5b73d]" />
                ))}
              </div>
              <Quote className="h-6 w-6 text-slate-300" />
            </div>
            <blockquote className="mt-5 flex-1 text-[14px] leading-relaxed text-slate-600">
              “{testimonials[1].quote}”
            </blockquote>
            <div className="mt-6 flex items-center gap-3 border-t border-black/[0.08] pt-4">
              <span className={cn("grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br text-[10px] font-semibold text-white", testimonials[1].tone)}>
                {testimonials[1].initials}
              </span>
              <div>
                <p className="text-xs font-semibold text-white">{testimonials[1].name}</p>
                <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-400">
                  {testimonials[1].role} · {testimonials[1].company}
                </p>
              </div>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-full border border-black/[0.1] bg-white/10 px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">
              {testimonials[1].metric}
            </span>
          </motion.figure>

          <motion.figure
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.6, delay: 0.12, ease: [0.44, 0, 0.56, 1] }}
            className="flex flex-col rounded-[28px] border border-black/[0.06] bg-white p-7"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center">
                {[0, 1, 2, 3, 4].map((i) => (
                  <Star key={i} className="h-3.5 w-3.5 fill-[#f5b73d] text-[#f5b73d]" />
                ))}
              </div>
              <Quote className="h-6 w-6 text-black/10" />
            </div>
            <blockquote className="mt-5 flex-1 text-[14px] leading-relaxed text-slate-600">
              “{testimonials[2].quote}”
            </blockquote>
            <div className="mt-6 flex items-center gap-3 border-t border-black/[0.06] pt-4">
              <span className={cn("grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br text-[10px] font-semibold text-white", testimonials[2].tone)}>
                {testimonials[2].initials}
              </span>
              <div>
                <p className="text-xs font-semibold text-[#1f2a47]">{testimonials[2].name}</p>
                <p className="font-mono text-[9px] uppercase tracking-[0.1em] text-slate-500">
                  {testimonials[2].role} · {testimonials[2].company}
                </p>
              </div>
            </div>
            <span className="mt-4 inline-flex w-fit rounded-full border border-[#22c55e]/20 bg-[#22c55e]/[0.08] px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.1em] text-[#149447]">
              {testimonials[2].metric}
            </span>
          </motion.figure>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ duration: 0.6, delay: 0.16, ease: [0.44, 0, 0.56, 1] }}
            className="grid grid-cols-2 gap-px overflow-hidden rounded-[28px] border border-black/[0.06] bg-black/[0.06] lg:col-span-2 lg:grid-cols-4"
          >
            {[
              ["2,400+", "teams onboarded"],
              ["48M+", "AI actions run"],
              ["11.6M", "emails delivered"],
              ["99.98%", "workflow uptime"],
            ].map(([value, label]) => (
              <div key={label} className="bg-white p-5 text-center sm:p-6">
                <p className="font-display text-2xl font-medium tracking-[-0.04em] text-[#1f2a47]">{value}</p>
                <p className="mt-1 font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">{label}</p>
              </div>
            ))}
          </motion.div>
        </div>
      </div>
    </section>
  );
}
