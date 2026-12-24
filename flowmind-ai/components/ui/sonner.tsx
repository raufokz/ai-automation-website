"use client";

import { Toaster as Sonner } from "sonner";

type ToasterProps = React.ComponentProps<typeof Sonner>;

export function Toaster({ ...props }: ToasterProps) {
  return (
    <Sonner
      theme="light"
      className="toaster group"
      toastOptions={{
        classNames: {
          toast:
            "group toast group-[.toaster]:bg-white group-[.toaster]:text-[#1f2a47] group-[.toaster]:border-black/[0.08] group-[.toaster]:shadow-[0_18px_50px_-24px_rgba(16,24,40,0.35)] group-[.toaster]:rounded-xl",
          description: "group-[.toast]:text-slate-500",
          actionButton: "group-[.toast]:bg-[#3f7bf7] group-[.toast]:text-white",
          cancelButton: "group-[.toast]:bg-slate-100 group-[.toast]:text-slate-600",
        },
      }}
      {...props}
    />
  );
}
