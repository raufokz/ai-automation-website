"use client";

import { SiteHeader } from "@/components/marketing/site-header";
import { SiteFooter } from "@/components/marketing/site-footer";
import { CtaBand } from "@/components/marketing/cta";
import { cn } from "@/lib/utils";

export function MarketingShell({
  children,
  className,
  showCta = true,
}: {
  children: React.ReactNode;
  className?: string;
  showCta?: boolean;
}) {
  return (
    <main className={cn("relative overflow-x-clip bg-white", className)}>
      <SiteHeader />
      {children}
      {showCta ? <CtaBand /> : null}
      <SiteFooter />
    </main>
  );
}
