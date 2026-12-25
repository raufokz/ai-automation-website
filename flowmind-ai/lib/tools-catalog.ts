/**
 * Everything listed here is a feature of this application: each entry opens a
 * working screen in the dashboard.
 */
export interface BuiltInTool {
  id: string;
  name: string;
  category: "Automation & AI" | "Customers" | "Work" | "Media" | "Growth";
  summary: string;
  href: string;
}

export const BUILT_IN_TOOLS: BuiltInTool[] = [
  { id: "workflows", name: "Workflows", category: "Automation & AI", summary: "Visual automations with webhooks, forms, schedules, delays, loops, AI steps, email, Sheets and Slack.", href: "/dashboard/workflows" },
  { id: "agents", name: "AI Agents", category: "Automation & AI", summary: "Give an agent a goal. It searches the web, reads your bookings and emails your contacts.", href: "/dashboard/agents" },
  { id: "chat", name: "AI Chat", category: "Automation & AI", summary: "A private assistant for drafts, ideas, translation and code, with dictation.", href: "/dashboard/chat" },
  { id: "chatbots", name: "AI Chatbots", category: "Customers", summary: "Chatbots trained on your documents, on your website and on Telegram.", href: "/dashboard/chatbots" },
  { id: "inbox", name: "Live chat inbox", category: "Customers", summary: "Take over a chat from the bot and reply yourself.", href: "/dashboard/inbox" },
  { id: "crm", name: "CRM", category: "Customers", summary: "Contacts, pipeline stages, AI lead scoring and CSV import and export.", href: "/dashboard/crm" },
  { id: "email", name: "Email campaigns", category: "Customers", summary: "Broadcasts and follow-ups from your own mailbox, with open and click counts.", href: "/dashboard/email" },
  { id: "forms", name: "Forms and surveys", category: "Customers", summary: "Public forms whose answers go to your CRM, email and workflows.", href: "/dashboard/forms" },
  { id: "bookings", name: "Booking pages", category: "Customers", summary: "A public link where people pick a time and get a calendar invite.", href: "/dashboard/bookings" },
  { id: "projects", name: "Projects", category: "Work", summary: "Tasks on a board, list or timeline, with due dates and hours.", href: "/dashboard/projects" },
  { id: "docs", name: "Docs", category: "Work", summary: "Pages and sub-pages with AI writing help and share links.", href: "/dashboard/docs" },
  { id: "tables", name: "Tables", category: "Work", summary: "Your own databases with typed columns and CSV import and export.", href: "/dashboard/tables" },
  { id: "sign", name: "E-Sign", category: "Work", summary: "Send a document and collect a simple electronic signature.", href: "/dashboard/sign" },
  { id: "recorder", name: "Screen recorder", category: "Media", summary: "Record your screen and share it with a link.", href: "/dashboard/studio" },
  { id: "images", name: "Image generator", category: "Media", summary: "Create pictures from a description.", href: "/dashboard/studio" },
  { id: "voice", name: "Voice-over", category: "Media", summary: "Read text aloud and download English voice-overs.", href: "/dashboard/studio" },
  { id: "speech", name: "Speech to text", category: "Media", summary: "Dictate with your microphone or transcribe an audio file.", href: "/dashboard/studio" },
  { id: "seo", name: "SEO tools", category: "Growth", summary: "On-page audit, keyword ideas and page speed.", href: "/dashboard/tools?tab=seo" },
  { id: "web-analytics", name: "Website analytics", category: "Growth", summary: "Visitors, pages and referrers for your website, without cookies.", href: "/dashboard/web-analytics" },
];

export interface NativeTool {
  id: "seo" | "email";
  name: string;
  description: string;
  creditCost: number;
  bullets: string[];
}

export const NATIVE_TOOLS: NativeTool[] = [
  {
    id: "seo",
    name: "SEO Audit",
    description: "Crawl any public page and get an honest on-page score in seconds.",
    creditCost: 3,
    bullets: [
      "Title, meta description, headings and canonical checks",
      "Image alt coverage, Open Graph and structured data",
      "Word count, link graph and mobile viewport",
      "SSRF-safe fetch — private/internal addresses are blocked",
    ],
  },
  {
    id: "email",
    name: "Email Outreach",
    description: "Send personalised outreach through your own Gmail SMTP or Brevo account.",
    creditCost: 0,
    bullets: [
      "Gmail app-password SMTP or Brevo API — your sender identity",
      "Spintax and {{name}} / {{company}} merge tags",
      "Plan-based monthly send limits enforced before delivery",
      "Every send logged with provider message id and errors",
    ],
  },
];

export const TOOL_PRICING = [
  {
    name: "Free",
    price: 0,
    tagline: "Try every native tool",
    limits: ["1,000 credits / month", "300 emails / month", "3 workflows", "1 chatbot"],
    cta: "Current plan",
  },
  {
    name: "Pro",
    price: 19,
    tagline: "For real outreach volume",
    limits: ["10,000 credits / month", "10,000 emails / month", "20 workflows", "10 seats"],
    cta: "Upgrade to Pro",
    featured: true,
  },
  {
    name: "Business",
    price: 49,
    tagline: "Unlimited scale",
    limits: ["Unlimited credits", "Unlimited emails", "Unlimited workflows", "Dedicated support"],
    cta: "Upgrade to Business",
  },
];
