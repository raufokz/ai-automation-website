export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  date: string;
  readTime: string;
  category: string;
  keywords: string[];
  content: string[];
};

export const BLOG_POSTS: BlogPost[] = [
  {
    slug: "ai-automation-workflows-for-small-business",
    title: "AI Automation Workflows for Small Business: A Practical Guide",
    description: "Learn how small teams use AI automation workflows to qualify leads, follow up faster, and save hours every week without hiring more staff.",
    date: "2026-05-10",
    readTime: "7 min read",
    category: "Automation",
    keywords: ["AI automation workflows", "small business automation", "lead qualification"],
    content: [
      "AI automation works best when it starts with a real bottleneck. For most small businesses, that bottleneck is follow-up: leads arrive, messages sit unanswered, and opportunities cool off.",
      "A simple workflow can fix this. Trigger on a new form submission, enrich the lead, score it with AI, send a personalized email, and notify your team when the lead is hot. The value is not just speed — it's consistency.",
      "Start with one workflow that has a clear outcome. Measure time saved and response rate. Then add the next workflow. This keeps automation reliable and easy to trust.",
      "AI Automation is built for this approach: visual workflows, AI nodes, CRM updates, and email outreach in one place so you can go from idea to live automation without glue code.",
    ],
  },
  {
    slug: "seo-audit-checklist-for-2026",
    title: "The SEO Audit Checklist for 2026: What to Fix First",
    description: "A practical on-page SEO audit checklist covering titles, meta descriptions, headings, Open Graph, schema, links and performance basics.",
    date: "2026-05-12",
    readTime: "8 min read",
    category: "SEO",
    keywords: ["SEO audit checklist", "on-page SEO", "technical SEO basics"],
    content: [
      "A good SEO audit starts with the basics that affect both rankings and click-through rate. Check your title tag, meta description, canonical URL, and H1 before chasing advanced tactics.",
      "Next, review content structure. Pages should have one clear H1, logical H2/H3 sections, and enough useful content to satisfy intent. Thin pages with vague copy rarely perform well.",
      "Then validate trust and sharing signals: Open Graph tags, Twitter cards, structured data, image alt text, and internal links. These make your pages easier to understand for search engines and more compelling in social previews.",
      "Finally, make audits repeatable. AI Automation's native SEO Audit tool runs these checks on any public URL and gives you a practical score so you can fix the highest-impact issues first.",
    ],
  },
  {
    slug: "cold-email-outreach-playbook",
    title: "Cold Email Outreach Playbook: Personalize, Send, and Track",
    description: "A simple cold email outreach playbook using personalization, spintax, clear offers, and deliverability-friendly sending.",
    date: "2026-05-14",
    readTime: "6 min read",
    category: "Email",
    keywords: ["cold email outreach", "email personalization", "Gmail SMTP outreach"],
    content: [
      "Cold email works when it feels relevant. The best outreach is short, specific, and grounded in something true about the recipient's business.",
      "Use merge tags for the basics like name and company, and use spintax sparingly to vary phrasing. The goal is natural language, not randomness.",
      "Send through your own mailbox when possible. Gmail SMTP or a provider like Brevo gives you control over sender identity and reply handling. Always test with a small batch before scaling.",
      "AI Automation's Email Outreach tool supports merge tags, spintax, Gmail/Brevo sending, and per-recipient logs so you can run outreach responsibly and see what actually happened.",
    ],
  },
];

export function getBlogPost(slug: string) {
  return BLOG_POSTS.find((p) => p.slug === slug);
}
