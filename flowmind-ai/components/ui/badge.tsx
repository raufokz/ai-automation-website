import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors focus:outline-none",
  {
    variants: {
      variant: {
        default: "border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.08] text-[#187adc]",
        secondary: "border-black/[0.08] bg-[#f9fafb] text-slate-600",
        success: "border-[#22c55e]/25 bg-[#22c55e]/[0.1] text-[#15803d]",
        warning: "border-amber-400/30 bg-amber-50 text-amber-700",
        destructive: "border-red-200 bg-red-50 text-red-600",
        violet: "border-[#8383eb]/25 bg-[#8383eb]/[0.1] text-[#5f5fd0]",
        outline: "border-black/[0.1] text-slate-600 bg-white",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof badgeVariants> {}

function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };
