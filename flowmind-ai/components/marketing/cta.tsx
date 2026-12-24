import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CtaBand() {
  return (
    <section className="bg-white px-4 pb-20 sm:px-6 sm:pb-24">
      <div className="container">
        <div className="noise braid-navy-surface relative overflow-hidden rounded-[36px] border border-[#1f2a47] px-6 py-16 text-center sm:px-12 sm:py-20">
          <div className="absolute inset-0 -z-0 soft-grid opacity-[0.12] [mask-image:radial-gradient(ellipse_70%_80%_at_50%_30%,#000_30%,transparent_100%)]" />
          <div className="absolute left-1/2 top-0 h-72 w-[700px] -translate-x-1/2 rounded-full bg-[#3f7bf7]/30 blur-3xl" />
          <div className="absolute -bottom-20 -right-10 h-64 w-64 rounded-full bg-[#8383eb]/25 blur-3xl" />
          <div className="absolute -bottom-10 -left-10 h-52 w-52 rounded-full bg-[#ff5d2c]/15 blur-3xl" />

          <div className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-black/[0.1] bg-white/10 px-3.5 py-1.5 font-mono text-[10px] font-medium uppercase tracking-[0.16em] text-white/85 backdrop-blur">
              <Sparkles className="h-3 w-3 text-[#f5b73d]" /> 1,000 free credits · No credit card
            </span>
            <h2 className="text-balance mx-auto mt-6 max-w-3xl font-display text-[36px] font-medium leading-[1.02] tracking-[-0.04em] text-white sm:text-[52px] lg:text-[62px]">
              Put your growth on
              <br className="hidden sm:block" /> autopilot
            </h2>
            <p className="text-balance mx-auto mt-5 max-w-xl text-[14px] leading-relaxed text-white/68 sm:text-[15px]">
              Join 2,400+ teams using AI Automation to automate lead qualification, support, email and follow-ups —
              all from one workspace.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Button asChild size="lg" className="group w-full px-7 sm:w-auto">
                <Link href="/signup">
                  Create your workspace
                  <ArrowUpRight className="h-4 w-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Link>
              </Button>
              <Button
                asChild
                size="lg"
                variant="outline"
                className="w-full border-white/25 bg-white/[0.06] text-white hover:bg-white/[0.14] hover:text-white sm:w-auto"
              >
                <Link href="/login">Sign in</Link>
              </Button>
            </div>
            <p className="mt-5 font-mono text-[10px] uppercase tracking-[0.14em] text-white/45">
              Free forever plan · Upgrade only when it pays for itself
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
