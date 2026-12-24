"use client";

import Link from "next/link";
import { ArrowUpRight, Check, Mail, Search, ExternalLink } from "lucide-react";
import { NATIVE_TOOLS } from "@/lib/tools-catalog";
import { RepoGrid } from "@/components/tools/repo-grid";
import { Reveal } from "@/components/marketing/reveal";
import { Button } from "@/components/ui/button";

export function ToolsCatalogClient() {
  return (
    <>
      <section id="native" className="bg-white py-20 sm:py-24">
        <div className="container">
          <Reveal>
            <div className="max-w-3xl">
              <div className="braid-kicker mb-5">Native tools</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">Runs inside AI Automation. No extra server.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">These tools work directly in your dashboard with your workspace, plan limits and usage logs.</p>
            </div>
          </Reveal>
          <div className="mt-10 grid gap-5 lg:grid-cols-2">
            {NATIVE_TOOLS.map((tool) => {
              const Icon = tool.id === "seo" ? Search : Mail;
              return (
                <Reveal key={tool.id}>
                  <div id={tool.id} className="braid-card h-full p-6 sm:p-8">
                    <div className="flex items-start justify-between gap-4">
                      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#3f7bf7]/[0.08] text-[#187adc]"><Icon className="h-5 w-5" /></div>
                      <span className="rounded-full bg-[#f7f8fa] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">{tool.creditCost === 0 ? "Plan-limited" : tool.creditCost + " credits / run"}</span>
                    </div>
                    <h3 className="mt-5 font-display text-[28px] font-medium tracking-[-0.03em] text-[#1f2a47]">{tool.name}</h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-slate-500">{tool.description}</p>
                    <ul className="mt-5 space-y-2.5">
                      {tool.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-3 text-[13px] text-slate-600"><span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#3f7bf7]/10 text-[#187adc]"><Check className="h-3 w-3" /></span>{b}</li>
                      ))}
                    </ul>
                    <div className="mt-6">
                      <Button asChild className="braid-cta h-10 rounded-full px-5">
                        <Link href={tool.id === "seo" ? "/signup" : "/signup"}>Use {tool.name} <ArrowUpRight className="h-4 w-4" /></Link>
                      </Button>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      <section id="studio" className="bg-[#f9fafb] py-20 sm:py-24">
        <div className="container">
          <Reveal>
            <div className="max-w-3xl">
              <div className="braid-kicker mb-5">Open-source studio</div>
              <h2 className="font-display text-[32px] font-medium tracking-[-0.04em] text-[#1f2a47] sm:text-[46px]">The self-hosted tools studio.</h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-500">A curated catalog of powerful open-source apps you can self-host and connect to your AI Automation workflows. Each card includes the repo, setup commands, and how to connect it.</p>
            </div>
          </Reveal>
          <div className="mt-10">
            <RepoGrid />
          </div>
          <Reveal delay={0.05}>
            <div className="mt-10 rounded-[24px] border border-black/[0.07] bg-white p-6 text-[13px] text-slate-600 sm:p-8">
              <p className="font-medium text-[#1f2a47]">Honest note</p>
              <p className="mt-2 leading-relaxed">These are external open-source projects, not features bundled into this app. AI Automation gives you a central place to discover them, copy setup commands, and connect them to your workflows.</p>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
