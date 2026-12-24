export const site = {
  name: "AI Automation",
  legalName: "AI Automation",
  domain: "ai-automation-services.io",
  url: "https://ai-automation-services.io",
  description:
    "AI Automation is the all-in-one platform for AI workflows, chatbots, email outreach, CRM, SEO tools and autonomous agents.",
  email: "hello@ai-automation-services.io",
  twitter: "https://x.com/aiautomation",
  github: "https://github.com/ai-automation-services",
  ogImage: "/opengraph-image",
} as const;

export function absoluteUrl(path = "/") {
  return new URL(path, site.url).toString();
}
