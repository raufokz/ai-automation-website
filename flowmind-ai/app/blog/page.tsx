import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Calendar, Clock } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { PageHero } from "@/components/marketing/page-hero";
import { Reveal } from "@/components/marketing/reveal";
import { BLOG_POSTS } from "@/lib/blog";

export const metadata: Metadata = {
  title: "Blog — AI Automation guides and playbooks",
  description: "Practical guides on AI automation, SEO audits, email outreach, chatbots and growth workflows from the AI Automation team.",
  alternates: { canonical: "/blog" },
};

export default function BlogPage() {
  return (
    <MarketingShell>
      <PageHero
        kicker="Blog"
        title={<>Guides for <span className="bg-[linear-gradient(90deg,#187adc,#8383eb)] bg-clip-text text-transparent">smarter automation</span>.</>}
        description="Practical playbooks on workflows, SEO, outreach and AI — written for operators who want results."
      />
      <section className="bg-white py-20 sm:py-24">
        <div className="container">
          <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
            {BLOG_POSTS.map((post, i) => (
              <Reveal key={post.slug} delay={i * 0.05}>
                <Link href={"/blog/" + post.slug} className="braid-card group block h-full p-6 transition-transform duration-300 hover:-translate-y-1">
                  <div className="flex items-center gap-3">
                    <span className="rounded-full bg-[#3f7bf7]/[0.08] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#187adc]">{post.category}</span>
                  </div>
                  <h2 className="mt-4 font-display text-[24px] font-medium leading-[1.15] tracking-[-0.02em] text-[#1f2a47] group-hover:text-[#187adc] transition-colors">{post.title}</h2>
                  <p className="mt-3 text-[13px] leading-relaxed text-slate-500">{post.description}</p>
                  <div className="mt-5 flex items-center gap-4 font-mono text-[10px] uppercase tracking-[0.1em] text-slate-400">
                    <span className="inline-flex items-center gap-1.5"><Calendar className="h-3 w-3" />{post.date}</span>
                    <span className="inline-flex items-center gap-1.5"><Clock className="h-3 w-3" />{post.readTime}</span>
                  </div>
                  <span className="mt-5 inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#187adc]">Read article <ArrowUpRight className="h-3 w-3" /></span>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
