import { Reveal } from "@/components/marketing/reveal";
import { cn } from "@/lib/utils";

export function PageHero({
  kicker,
  title,
  description,
  children,
  align = "center",
  className,
}: {
  kicker?: string;
  title: React.ReactNode;
  description?: string;
  children?: React.ReactNode;
  align?: "center" | "left";
  className?: string;
}) {
  return (
    <section className={cn("relative overflow-hidden braid-hero-bg pt-32 pb-16 sm:pt-40 sm:pb-20", className)}>
      <div className="pointer-events-none absolute inset-0 soft-grid opacity-50" />
      <div className="pointer-events-none absolute left-1/2 top-[-120px] h-[420px] w-[720px] -translate-x-1/2 rounded-full bg-[#3f7bf7]/[0.08] blur-3xl" />
      <div className="container relative">
        <div className={cn("max-w-3xl", align === "center" ? "mx-auto text-center" : "") }>
          {kicker ? (
            <Reveal>
              <div className={cn("braid-kicker mb-5", align === "center" && "mx-auto")}>{kicker}</div>
            </Reveal>
          ) : null}
          <Reveal delay={0.05}>
            <h1 className="text-balance font-display text-[38px] font-medium leading-[1.02] tracking-[-0.045em] text-[#1f2a47] sm:text-[56px] lg:text-[68px]">
              {title}
            </h1>
          </Reveal>
          {description ? (
            <Reveal delay={0.1}>
              <p className={cn("mt-6 max-w-2xl text-[15px] leading-relaxed text-slate-600 sm:text-[17px]", align === "center" && "mx-auto") }>
                {description}
              </p>
            </Reveal>
          ) : null}
          {children ? <Reveal delay={0.15}><div className="mt-8">{children}</div></Reveal> : null}
        </div>
      </div>
    </section>
  );
}
