import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "@fontsource/manrope/800.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";
import { Providers } from "@/components/providers";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || site.url),
  title: {
    default: "AI Automation — AI workflows, chatbots, CRM & email in one platform",
    template: "%s | AI Automation",
  },
  description: site.description,
  keywords: [
    "AI automation",
    "workflow builder",
    "AI chatbot",
    "email outreach",
    "SEO audit",
    "CRM",
    "AI agents",
    "self-hosted tools",
    "SaaS",
  ],
  alternates: { canonical: "/" },
  openGraph: {
    title: "AI Automation — Put your growth on autopilot",
    description:
      "Build AI workflows, train chatbots on your knowledge, run email outreach and let agents do the busywork.",
    type: "website",
    siteName: site.name,
    url: site.url,
  },
  twitter: {
    card: "summary_large_image",
    title: "AI Automation",
    description: "The all-in-one AI automation platform. Start free.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1020" },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-body text-foreground">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
