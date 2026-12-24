import { cn } from "@/lib/utils";

export function SectionHeading({
  kicker,
  title,
  description,
  align = "center",
  className,
}: {
  kicker?: string;
  title: React.ReactNode;
  description?: string;
  align?: "center" | "left";
  className?: string;
}) {
  return (
    <div className={cn("max-w-3xl", align === "center" && "mx-auto text-center", className)}>
      {kicker ? <div className="braid-kicker mb-5">{kicker}</div> : null}
      <h2 className="text-balance font-display text-[32px] font-medium leading-[1.04] tracking-[-0.04em] text-[#1f2a47] sm:text-[44px] lg:text-[54px]">
        {title}
      </h2>
      {description ? (
        <p
          className={cn(
            "text-balance mt-5 max-w-2xl text-[14px] leading-relaxed text-slate-500 sm:text-[15px]",
            align === "center" && "mx-auto",
          )}
        >
          {description}
        </p>
      ) : null}
    </div>
  );
}
