import * as React from "react";
import { cn } from "@/lib/utils";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[80px] w-full rounded-xl border border-black/[0.1] bg-white px-3 py-2 text-sm text-[#1f2a47] shadow-[0_1px_2px_rgba(16,24,40,0.04)] transition-all duration-200 placeholder:text-slate-400 focus-visible:border-[#3f7bf7]/50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3f7bf7]/[0.08] disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";

export { Textarea };
