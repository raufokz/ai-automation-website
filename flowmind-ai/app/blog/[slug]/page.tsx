import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Calendar, Clock } from "lucide-react";
import { MarketingShell } from "@/components/marketing/marketing-shell";
import { Reveal } from "@/components/marketing/reveal";
import { BLOG_POSTS, getBlogPost } from "@/lib/blog";
import { Button } from "@/components/ui/button";

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return BLOG_POSTS.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const post = getBlogPost(slug);
  if (!post) return {};
  return {
    title: post.title + " — AI Automation Blog",
    description: post.description,
    alternates: { canonical: "/blog/" + post.slug },
    keywords: post.keywords,
    openGraph: { title: post.title, description: post.description, url: "/blog/" + post.slug, type: "article" },
  };
}

export default async function BlogPostPage({ params }: Props) {
  const { slug } = await params;
  const post = getBlogPost(slug);
  if (!post) notFound();

  return (
    <MarketingShell>
      <section className="relative overflow-hidden braid-hero-bg pt-32 pb-12 sm:pt-40 sm:pb-16">
        <div className="pointer-events-none absolute inset-0 soft-grid opacity-50" />
        <div className="container relative max-w-4xl">
          <Reveal>
            <Link href="/blog" className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.12em] text-slate-500 hover:text-[#187adc]">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to blog
            </Link>
          </Reveal>
          <Reveal delay={0.05}>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <span className="rounded-full bg-[#3f7bf7]/[0.08] px-3 py-1 font-mono text-[10px] uppercase tracking-[0.12em] text-[#187adc]">{post.category}</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-slate-400"><Calendar className="h-3 w-3" />{post.date}</span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.1em] text-slate-400"><Clock className="h-3 w-3" />{post.readTime}</span>
            </div>
          </Reveal>
          <Reveal delay={0.1}>
            <h1 className="mt-5 font-display text-[36px] font-medium leading-[1.06] tracking-[-0.04em] text-[#1f2a47] sm:text-[54px]">{post.title}</h1>
            <p className="mt-5 max-w-2xl text-[16px] leading-relaxed text-slate-600">{post.description}</p>
          </Reveal>
        </div>
      </section>
      <section className="bg-white py-16 sm:py-20">
        <div className="container max-w-3xl">
          <article className="space-y-6">
            {post.content.map((para, i) => (
              <p key={i} className="text-[16px] leading-[1.9] text-slate-600">{para}</p>
            ))}
          </article>
          <div className="mt-12 rounded-[24px] border border-black/[0.07] bg-[#f7f8fa] p-6 sm:p-8">
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#187adc]">Put this into action</p>
            <h2 className="mt-2 font-display text-[26px] font-medium tracking-[-0.03em] text-[#1f2a47]">Automate it with AI Automation.</h2>
            <p className="mt-2 text-[14px] leading-relaxed text-slate-500">Build workflows, run SEO audits, and send personalized outreach from one workspace.</p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Button asChild className="braid-cta h-10 rounded-full px-5"><Link href="/signup">Start free</Link></Button>
              <Button asChild variant="outline" className="h-10 rounded-full px-5"><Link href="/tools">Explore tools</Link></Button>
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
