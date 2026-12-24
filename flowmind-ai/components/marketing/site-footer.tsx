import Link from "next/link";
import { Github, Linkedin, Twitter } from "lucide-react";
import { Logo } from "@/components/brand/logo";

const columns = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "/features" },
      { label: "Tools hub", href: "/tools" },
      { label: "Workflow builder", href: "/features#workflows" },
      { label: "AI chatbots", href: "/features#chatbots" },
      { label: "Email outreach", href: "/features#email" },
      { label: "Pricing", href: "/pricing" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "About", href: "/about" },
      { label: "Blog", href: "/blog" },
      { label: "Changelog", href: "/changelog" },
      { label: "Contact", href: "/contact" },
      { label: "Careers", href: "mailto:careers@ai-automation-services.io" },
    ],
  },
  {
    title: "Resources",
    links: [
      { label: "SEO audit tool", href: "/tools#seo" },
      { label: "Email sender", href: "/tools#email" },
      { label: "Open-source studio", href: "/tools#studio" },
      { label: "Documentation", href: "/features#faq" },
      { label: "Status", href: "/changelog" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy", href: "/privacy" },
      { label: "Terms", href: "/terms" },
      { label: "Contact", href: "/contact" },
      { label: "Security", href: "/about#trust" },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-black/[0.07] bg-[#f9fafb]">
      <div className="container py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[1.3fr_2fr]">
          <div>
            <Logo />
            <p className="mt-5 max-w-xs text-[13px] leading-relaxed text-slate-500">
              The all-in-one AI automation platform. Build workflows, train chatbots, run email campaigns,
              manage your CRM and deploy AI agents — from one workspace.
            </p>
            <div className="mt-5 flex items-center gap-2">
              {[
                { icon: Twitter, label: "Twitter", href: "https://x.com" },
                { icon: Github, label: "GitHub", href: "https://github.com" },
                { icon: Linkedin, label: "LinkedIn", href: "https://linkedin.com" },
              ].map((social) => (
                <a
                  key={social.label}
                  href={social.href}
                  aria-label={social.label}
                  className="grid h-9 w-9 place-items-center rounded-full border border-black/[0.08] bg-white text-slate-500 transition-all duration-300 hover:-translate-y-0.5 hover:border-[#3f7bf7]/30 hover:text-[#187adc]"
                >
                  <social.icon className="h-3.5 w-3.5" />
                </a>
              ))}
            </div>
            <div className="mt-6 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-slate-500">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#22c55e]" />
              All systems operational
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4">
            {columns.map((column) => (
              <div key={column.title}>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-[#1f2a47]">
                  {column.title}
                </p>
                <ul className="mt-4 space-y-2.5">
                  {column.links.map((link) => (
                    <li key={link.label}>
                      <Link
                        href={link.href}
                        className="text-[12px] text-slate-500 transition-colors duration-300 hover:text-[#187adc]"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 flex flex-col items-center justify-between gap-4 border-t border-black/[0.07] pt-6 sm:flex-row">
          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-slate-400">
            © {new Date().getFullYear()} AI Automation. All rights reserved.
          </p>
          <div className="flex items-center gap-5 font-mono text-[10px] uppercase tracking-[0.1em] text-slate-400">
            <Link href="/privacy" className="transition-colors hover:text-[#187adc]">
              Privacy
            </Link>
            <Link href="/terms" className="transition-colors hover:text-[#187adc]">
              Terms
            </Link>
            <span className="flex items-center gap-1.5 text-slate-500">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" /> SOC 2 ready
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}
