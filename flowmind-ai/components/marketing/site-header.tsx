"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const links = [
  { label: "Features", href: "/features" },
  { label: "Tools", href: "/tools" },
  { label: "Pricing", href: "/pricing" },
  { label: "Blog", href: "/blog" },
  { label: "About", href: "/about" },
];

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5 sm:pt-5">
      <div
        className={cn(
          "braid-pill mx-auto flex h-[62px] max-w-[1180px] items-center gap-3 px-3 transition-all duration-500 sm:h-[68px] sm:px-4",
          scrolled ? "bg-white/90 shadow-[0_22px_60px_-30px_rgba(31,42,71,0.55)]" : "bg-white/65",
        )}
      >
        <Logo className="shrink-0 pl-1" />

        <nav className="mx-auto hidden items-center gap-0.5 lg:flex" aria-label="Main">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-full px-3.5 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-slate-600 transition-colors duration-300 hover:bg-[#3f7bf7]/[0.06] hover:text-[#1f2a47]"
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          <ThemeToggle className="h-9 w-9 rounded-full" />
          <Link
            href="/login"
            className="rounded-full px-3.5 py-2 font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-slate-600 transition-colors hover:text-[#1f2a47]"
          >
            Sign in
          </Link>
          <Button asChild size="sm" className="group h-9 pl-4 pr-3.5 text-[11px] font-mono uppercase tracking-[0.12em]">
            <Link href="/signup">
              Get started
              <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
            </Link>
          </Button>
        </div>

        <div className="ml-auto flex items-center gap-2 lg:hidden">
          <ThemeToggle className="h-9 w-9 rounded-full" />
          <Button asChild size="sm" className="h-9 px-4 text-[11px] font-mono uppercase tracking-[0.1em]">
            <Link href="/signup">Start free</Link>
          </Button>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu" className="h-9 w-9">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-[88%] max-w-sm border-l-black/[0.06] bg-white p-6">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <div className="mt-6 flex flex-col gap-1">
                <Logo className="mb-4" />
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => setOpen(false)}
                    className="rounded-2xl px-3 py-3 font-mono text-xs uppercase tracking-[0.14em] text-slate-600 hover:bg-[#3f7bf7]/[0.06] hover:text-[#1f2a47]"
                  >
                    {link.label}
                  </Link>
                ))}
                <div className="mt-4 flex flex-col gap-2 border-t border-black/[0.06] pt-4">
                  <Button asChild variant="outline">
                    <Link href="/login" onClick={() => setOpen(false)}>
                      Sign in
                    </Link>
                  </Button>
                  <Button asChild className="braid-cta">
                    <Link href="/signup" onClick={() => setOpen(false)}>
                      Start free
                    </Link>
                  </Button>
                </div>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </header>
  );
}
