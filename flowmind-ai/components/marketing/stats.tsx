"use client";

import { ArrowUpRight, Quote } from "lucide-react";
import { Counter } from "./counter";
import { Reveal } from "./reveal";

const stats = [
  { value: 48, suffix: "M+", decimals: 0, label: "AI actions run", note: "across every workspace" },
  { value: 99.98, suffix: "%", decimals: 2, label: "Platform uptime", note: "trailing 12 months" },
  { value: 2400, suffix: "+", decimals: 0, label: "Teams onboarded", note: "from seed to enterprise" },
  { value: 11.6, suffix: "M", decimals: 1, label: "Emails delivered", note: "tracked end to end" },
];

export function Stats() {
  return (
    <section className="relative bg-white py-20 sm:py-24">
      <div className="container">
        <div className="grid items-start gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <Reveal>
            <div className="braid-kicker mb-5">Stats</div>
            <h2 className="font-display text-[34px] font-medium leading-[1.03] tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">
              Real results from
              <br />
              real users
            </h2>
            <p className="mt-5 max-w-md font-mono text-[11px] font-medium uppercase leading-[1.9] tracking-[0.12em] text-slate-500">
              This automation layer helped teams streamline operations, recover hours every week and gain
              complete control over their pipeline.
            </p>

            <figure className="mt-9 rounded-[24px] border border-black/[0.06] bg-[#f9fafb] p-6">
              <Quote className="h-5 w-5 text-[#3f7bf7]" />
              <blockquote className="mt-4 text-[14px] leading-relaxed text-slate-600">
                “We replaced three tools and a part-time ops contractor with AI Automation. The lead qualifier
                alone paid for the year in six weeks.”
              </blockquote>
              <figcaption className="mt-5 flex items-center gap-3">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-[linear-gradient(135deg,#187adc,#8383eb)] text-[11px] font-semibold text-white">
                  PN
                </span>
                <div>
                  <p className="text-xs font-semibold text-[#1f2a47]">Priya Nair</p>
                  <p className="font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">
                    VP RevOps · Northstar
                  </p>
                </div>
                <ArrowUpRight className="ml-auto h-4 w-4 text-[#3f7bf7]" />
              </figcaption>
            </figure>
          </Reveal>

          <Reveal delay={0.1}>
            <div className="overflow-hidden rounded-[32px] border border-black/[0.06] bg-[#f1efee]">
              <div className="grid grid-cols-1 sm:grid-cols-2">
                {stats.map((stat, index) => (
                  <div
                    key={stat.label}
                    className={[
                      "relative p-7 sm:p-8",
                      index % 2 === 0 ? "sm:border-r border-black/[0.06]" : "",
                      index < 2 ? "border-b border-black/[0.06]" : "",
                      "after:absolute after:inset-x-0 after:bottom-0 after:h-px after:bg-black/[0.06] last:after:hidden sm:after:hidden",
                    ].join(" ")}
                  >
                    <p className="font-display text-[40px] font-medium leading-none tracking-[-0.05em] text-[#1f2a47] sm:text-[52px]">
                      <Counter value={stat.value} suffix={stat.suffix} decimals={stat.decimals} />
                    </p>
                    <p className="mt-3 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-[#1f2a47]">
                      {stat.label}
                    </p>
                    <p className="mt-1 text-[11px] text-slate-500">{stat.note}</p>
                  </div>
                ))}
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-black/[0.06] px-7 py-4">
                <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-slate-500">
                  Updated live from the credit ledger
                </span>
                <span className="flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[#149447]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22c55e]" /> Operational
                </span>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
