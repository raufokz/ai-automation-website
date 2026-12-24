import Link from "next/link";
import { cn } from "@/lib/utils";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "relative grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-[linear-gradient(135deg,#187adc_0%,#3f7bf7_55%,#8383eb_100%)] shadow-[0_8px_18px_-10px_rgba(63,123,247,0.9),inset_0_1px_0_rgba(255,255,255,0.4)]",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="h-4 w-4 text-white" aria-hidden>
        <path
          d="M5 17.5c0-3 2-5 5-5h4c3 0 5-2 5-5"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
        />
        <circle cx="5" cy="17.5" r="2.1" fill="currentColor" />
        <circle cx="19" cy="7.5" r="2.1" fill="currentColor" />
        <circle cx="12" cy="12.5" r="2.1" fill="currentColor" className="opacity-80" />
      </svg>
    </span>
  );
}

export function Logo({
  className,
  href = "/",
  showText = true,
  subtitle,
}: {
  className?: string;
  href?: string;
  showText?: boolean;
  subtitle?: string;
}) {
  return (
    <Link href={href} className={cn("group flex items-center gap-2.5", className)}>
      <LogoMark />
      {showText && (
        <span className="flex flex-col leading-none">
          <span className="font-display text-[15px] font-semibold tracking-[-0.03em] text-[#1f2a47]">
            AI Automation <span className="text-[#3f7bf7]">AI</span>
          </span>
          {subtitle ? (
            <span className="mt-1 font-mono text-[9px] font-medium uppercase tracking-[0.16em] text-slate-500">
              {subtitle}
            </span>
          ) : null}
        </span>
      )}
    </Link>
  );
}
