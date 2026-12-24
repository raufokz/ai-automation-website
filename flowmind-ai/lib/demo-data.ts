import type {
  ActivityItem,
  Agent,
  AgentTask,
  AnalyticsData,
  Campaign,
  Chatbot,
  ChatbotDocument,
  Contact,
  EmailList,
  Integration,
  Workflow,
  WorkflowDefinition,
  WorkflowNode,
  WorkflowNodeData,
  WorkflowNodeKind,
  WorkspaceContext,
} from "./types";

const now = Date.now();
const daysAgo = (days: number, hourOffset = 0) =>
  new Date(now - days * 86_400_000 - hourOffset * 3_600_000).toISOString();

/* ------------------------------------------------------------------ */
/* Workspace                                                           */
/* ------------------------------------------------------------------ */

export const demoContext: WorkspaceContext = {
  demo: true,
  user: {
    id: "demo-user",
    email: "maya@acmegrowth.io",
    name: "Maya Chen",
    avatarUrl: null,
  },
  workspace: {
    id: "demo-workspace",
    name: "Acme Growth Labs",
    slug: "acme-growth-labs",
    planId: "pro",
    createdAt: daysAgo(190),
  },
  role: "owner",
  credits: { used: 6_842, limit: 10_000, remaining: 3_158 },
};

export const demoMembers = [
  { id: "m1", name: "Maya Chen", email: "maya@acmegrowth.io", role: "owner" as const, status: "active" as const },
  { id: "m2", name: "Dev Patel", email: "dev@acmegrowth.io", role: "admin" as const, status: "active" as const },
  { id: "m3", name: "Sofia Ramirez", email: "sofia@acmegrowth.io", role: "member" as const, status: "active" as const },
  { id: "m4", name: "Liam O'Connor", email: "liam@acmegrowth.io", role: "member" as const, status: "invited" as const },
];

/* ------------------------------------------------------------------ */
/* Workflow helpers                                                     */
/* ------------------------------------------------------------------ */

export function makeNode(
  id: string,
  kind: WorkflowNodeKind,
  subtype: string,
  label: string,
  x: number,
  y: number,
  config: WorkflowNodeData["config"] = {},
  description = "",
): WorkflowNode {
  return {
    id,
    type: "ai-automation",
    position: { x, y },
    data: { label, kind, subtype, description, config },
  };
}

const leadQualifier: WorkflowDefinition = {
  nodes: [
    makeNode("trigger-1", "trigger", "webhook", "New lead webhook", 0, 160, {
      method: "POST",
      path: "/hooks/lead",
    }, "Starts when a new lead is posted to your webhook URL."),
    makeNode("ai-1", "ai", "gpt_prompt", "Score & summarize lead", 330, 160, {
      model: "gpt-4o-mini",
      prompt:
        "Score this lead from 0-100 based on company size, budget and intent. Return JSON with score, tier and a one-line summary.",
      temperature: 0.2,
    }, "Uses an LLM to qualify the inbound lead."),
    makeNode("cond-1", "condition", "branch", "Score ≥ 70?", 660, 160, {
      field: "ai.score",
      operator: ">=",
      value: "70",
    }, "Routes high-intent leads to sales."),
    makeNode("crm-1", "action", "crm_contact", "Add to CRM pipeline", 990, 60, {
      pipeline: "New",
      owner: "round_robin",
    }, "Creates a contact in the New stage."),
    makeNode("email-1", "action", "send_email", "Send intro sequence", 990, 280, {
      template: "Hot lead intro",
      from: "sales@acmegrowth.io",
    }, "Sends the hot-lead email sequence."),
    makeNode("delay-1", "delay", "wait", "Wait 2 days", 1320, 60, { amount: "2", unit: "days" }),
    makeNode("crm-2", "action", "crm_contact", "Create nurture task", 1320, 280, {
      pipeline: "Contacted",
      owner: "marketing",
    }),
  ],
  edges: [
    { id: "e1", source: "trigger-1", target: "ai-1", animated: true },
    { id: "e2", source: "ai-1", target: "cond-1", animated: true },
    { id: "e3", source: "cond-1", target: "crm-1", sourceHandle: "true", label: "Yes" },
    { id: "e4", source: "cond-1", target: "email-1", sourceHandle: "false", label: "No" },
    { id: "e5", source: "crm-1", target: "delay-1" },
    { id: "e6", source: "email-1", target: "crm-2" },
  ],
};

const supportTriage: WorkflowDefinition = {
  nodes: [
    makeNode("t1", "trigger", "form_submit", "Support form submitted", 0, 140, { form: "Contact us" }),
    makeNode("a1", "ai", "gpt_prompt", "Classify & draft reply", 320, 140, {
      model: "gpt-4o-mini",
      prompt: "Classify the ticket and draft a helpful reply. Never invent policy.",
      temperature: 0.4,
    }),
    makeNode("c1", "condition", "branch", "Urgent?", 640, 140, { field: "ai.priority", operator: "=", value: "high" }),
    makeNode("d1", "delay", "wait", "Wait 15 minutes", 960, 40, { amount: "15", unit: "minutes" }),
    makeNode("s1", "action", "http_request", "Notify Slack channel", 960, 260, {
      method: "POST",
      url: "https://hooks.slack.com/services/…",
    }),
    makeNode("e1", "action", "send_email", "Send acknowledgement", 1280, 140, { template: "Support ack" }),
  ],
  edges: [
    { id: "e1", source: "t1", target: "a1", animated: true },
    { id: "e2", source: "a1", target: "c1", animated: true },
    { id: "e3", source: "c1", target: "s1", sourceHandle: "true", label: "Yes" },
    { id: "e4", source: "c1", target: "d1", sourceHandle: "false", label: "No" },
    { id: "e5", source: "d1", target: "e1" },
  ],
};

const revenueDigest: WorkflowDefinition = {
  nodes: [
    makeNode("t1", "trigger", "schedule", "Every Monday 9am", 0, 140, { cron: "0 9 * * 1", timezone: "UTC" }),
    makeNode("a1", "action", "http_request", "Pull Stripe revenue", 320, 140, {
      method: "GET",
      url: "https://api.stripe.com/v1/charges",
    }),
    makeNode("ai1", "ai", "gpt_prompt", "Write executive summary", 640, 140, {
      model: "gpt-4o-mini",
      prompt: "Summarize this week's revenue, highlight anomalies, and suggest one action.",
    }),
    makeNode("e1", "action", "send_email", "Email leadership team", 960, 140, { template: "Revenue digest" }),
  ],
  edges: [
    { id: "e1", source: "t1", target: "a1", animated: true },
    { id: "e2", source: "a1", target: "ai1", animated: true },
    { id: "e3", source: "ai1", target: "e1", animated: true },
  ],
};

const abandonedFollowUp: WorkflowDefinition = {
  nodes: [
    makeNode("t1", "trigger", "form_submit", "Demo requested", 0, 160, { form: "Book demo" }),
    makeNode("d1", "delay", "wait", "Wait 1 day", 300, 160, { amount: "1", unit: "days" }),
    makeNode("e1", "action", "send_email", "Nudge email", 600, 160, { template: "Demo follow-up" }),
    makeNode("d2", "delay", "wait", "Wait 3 days", 900, 160, { amount: "3", unit: "days" }),
    makeNode("c1", "condition", "branch", "Opened email?", 1200, 160, { field: "email.opened", operator: "=", value: "true" }),
    makeNode("x1", "action", "crm_contact", "Assign to SDR", 1500, 60, { pipeline: "Contacted" }),
    makeNode("x2", "action", "crm_contact", "Move to nurture", 1500, 280, { pipeline: "New" }),
  ],
  edges: [
    { id: "e1", source: "t1", target: "d1", animated: true },
    { id: "e2", source: "d1", target: "e1", animated: true },
    { id: "e3", source: "e1", target: "d2" },
    { id: "e4", source: "d2", target: "c1" },
    { id: "e5", source: "c1", target: "x1", sourceHandle: "true", label: "Yes" },
    { id: "e6", source: "c1", target: "x2", sourceHandle: "false", label: "No" },
  ],
};

const invoiceChaser: WorkflowDefinition = {
  nodes: [
    makeNode("t1", "trigger", "schedule", "Daily invoice check", 0, 140, { cron: "0 8 * * *", timezone: "UTC" }),
    makeNode("a1", "action", "google_sheet", "Read overdue invoices", 320, 140, { spreadsheet: "Invoices 2026" }),
    makeNode("loop1", "loop", "for_each", "For each invoice", 640, 140, { items: "sheets.rows" }),
    makeNode("e1", "action", "send_email", "Send payment reminder", 960, 140, { template: "Payment reminder" }),
  ],
  edges: [
    { id: "e1", source: "t1", target: "a1", animated: true },
    { id: "e2", source: "a1", target: "loop1", animated: true },
    { id: "e3", source: "loop1", target: "e1", animated: true },
  ],
};

const contentRepurposer: WorkflowDefinition = {
  nodes: [
    makeNode("t1", "trigger", "email_received", "New podcast uploaded", 0, 160, { inbox: "content@acmegrowth.io" }),
    makeNode("ai1", "ai", "gpt_prompt", "Generate social posts", 320, 160, {
      model: "gpt-4o-mini",
      prompt: "Turn the transcript into 5 LinkedIn posts and 3 tweets. Keep the author's voice.",
    }),
    makeNode("ai2", "ai", "gpt_prompt", "Write newsletter", 640, 160, { model: "gpt-4o-mini", prompt: "Write a 400-word newsletter." }),
    makeNode("a1", "action", "send_email", "Draft to content team", 960, 160, { template: "Content review" }),
  ],
  edges: [
    { id: "e1", source: "t1", target: "ai1", animated: true },
    { id: "e2", source: "ai1", target: "ai2", animated: true },
    { id: "e3", source: "ai2", target: "a1", animated: true },
  ],
};

export const demoWorkflows: Workflow[] = [
  {
    id: "wf_lead_qualifier",
    name: "Inbound Lead Qualifier",
    description: "Scores every inbound lead, routes hot leads to sales and enrolls the rest in nurture.",
    status: "active",
    definition: leadQualifier,
    runCount: 1_284,
    successRate: 98.4,
    creditsUsed: 3_940,
    updatedAt: daysAgo(0, 2),
  },
  {
    id: "wf_support_triage",
    name: "Support Triage & Reply",
    description: "Classifies support tickets, drafts replies and escalates urgent issues to Slack.",
    status: "active",
    definition: supportTriage,
    runCount: 892,
    successRate: 96.1,
    creditsUsed: 1_506,
    updatedAt: daysAgo(1, 4),
  },
  {
    id: "wf_revenue_digest",
    name: "Weekly Revenue Digest",
    description: "Pulls Stripe revenue every Monday and emails an AI-written executive summary.",
    status: "draft",
    definition: revenueDigest,
    runCount: 0,
    successRate: 0,
    creditsUsed: 0,
    updatedAt: daysAgo(2, 1),
  },
  {
    id: "wf_demo_followup",
    name: "Abandoned Demo Follow-up",
    description: "Follows up with demo requests that didn't book, with branching by email engagement.",
    status: "active",
    definition: abandonedFollowUp,
    runCount: 3_041,
    successRate: 92.7,
    creditsUsed: 812,
    updatedAt: daysAgo(3),
  },
  {
    id: "wf_invoice_chaser",
    name: "Invoice Chaser",
    description: "Reads overdue invoices from Google Sheets and sends escalating payment reminders.",
    status: "paused",
    definition: invoiceChaser,
    runCount: 466,
    successRate: 99.2,
    creditsUsed: 584,
    updatedAt: daysAgo(6),
  },
  {
    id: "wf_content_repurposer",
    name: "Podcast Content Repurposer",
    description: "Turns each new podcast episode into social posts, a newsletter and a review draft.",
    status: "draft",
    definition: contentRepurposer,
    runCount: 0,
    successRate: 0,
    creditsUsed: 0,
    updatedAt: daysAgo(8),
  },
];

/* ------------------------------------------------------------------ */
/* Chatbots                                                            */
/* ------------------------------------------------------------------ */

const supportPrompt =
  "You are AI Automation Support Copilot for Acme Growth Labs. Answer product questions using only the knowledge base. Be concise, friendly and never invent pricing or policy. If you don't know, offer to connect the visitor with a human.";

export const demoChatbots: Chatbot[] = [
  {
    id: "bot_support",
    name: "Support Copilot",
    description: "Answers product and billing questions on the website 24/7.",
    systemPrompt: supportPrompt,
    personality: "Friendly, concise, solution-oriented",
    model: "gpt-4o-mini",
    temperature: 0.3,
    channels: { website: true, whatsapp: false, telegram: false },
    embedKey: "fm_live_7b3c9a12d4e8",
    status: "active",
    conversations: 4_182,
    messages: 18_420,
    updatedAt: daysAgo(0, 1),
  },
  {
    id: "bot_concierge",
    name: "Website Concierge",
    description: "Qualifies visitors and books demos in the marketing site widget.",
    systemPrompt:
      "You are the Acme Growth Labs concierge. Welcome visitors, learn their company size and goal, then recommend a demo. Never quote custom pricing.",
    personality: "Warm, curious, consultative",
    model: "gpt-4o-mini",
    temperature: 0.5,
    channels: { website: true, whatsapp: true, telegram: false },
    embedKey: "fm_live_2e8d14a7c901",
    status: "active",
    conversations: 2_704,
    messages: 9_680,
    updatedAt: daysAgo(2),
  },
  {
    id: "bot_lead_qual",
    name: "Lead Qualifier Bot",
    description: "Internal Slack bot that scores inbound leads against your ICP.",
    systemPrompt:
      "You are an internal sales assistant. Score leads against the ICP: 20-500 employees, B2B SaaS, marketing or RevOps buyer. Return a score and reason.",
    personality: "Direct, analytical",
    model: "gpt-4o",
    temperature: 0.1,
    channels: { website: false, whatsapp: false, telegram: true },
    embedKey: "fm_live_9a1f6c33b740",
    status: "draft",
    conversations: 0,
    messages: 0,
    updatedAt: daysAgo(5),
  },
];

export const demoChatbotDocuments: ChatbotDocument[] = [
  {
    id: "doc_1",
    chatbotId: "bot_support",
    name: "product-handbook.pdf",
    sourceType: "pdf",
    sourceUrl: null,
    chunkCount: 84,
    status: "ready",
    createdAt: daysAgo(12),
  },
  {
    id: "doc_2",
    chatbotId: "bot_support",
    name: "billing-faq.docx",
    sourceType: "docx",
    sourceUrl: null,
    chunkCount: 26,
    status: "ready",
    createdAt: daysAgo(10),
  },
  {
    id: "doc_3",
    chatbotId: "bot_support",
    name: "https://docs.acmegrowth.io",
    sourceType: "url",
    sourceUrl: "https://docs.acmegrowth.io",
    chunkCount: 132,
    status: "ready",
    createdAt: daysAgo(3),
  },
  {
    id: "doc_4",
    chatbotId: "bot_concierge",
    name: "positioning.md",
    sourceType: "txt",
    sourceUrl: null,
    chunkCount: 12,
    status: "ready",
    createdAt: daysAgo(8),
  },
];

/* ------------------------------------------------------------------ */
/* CRM                                                                 */
/* ------------------------------------------------------------------ */

export const demoContacts: Contact[] = [
  {
    id: "c_1",
    name: "Priya Nair",
    email: "priya@northstar.io",
    company: "Northstar Analytics",
    phone: "+1 (415) 555-0132",
    stage: "qualified",
    tags: ["Enterprise", "Demo booked"],
    notes: "Evaluating 3 vendors. Security review is the main blocker. Follow up with SOC 2 report.",
    score: 92,
    value: 24_000,
    source: "Website demo",
    lastContactedAt: daysAgo(1),
    followUpAt: daysAgo(-2),
    createdAt: daysAgo(9),
  },
  {
    id: "c_2",
    name: "Marcus Webb",
    email: "marcus@harborline.com",
    company: "Harborline Logistics",
    phone: "+1 (206) 555-0188",
    stage: "contacted",
    tags: ["Mid-market", "Ops"],
    notes: "Wants to automate invoice triage. Budget approved for Q1.",
    score: 78,
    value: 12_000,
    source: "LinkedIn",
    lastContactedAt: daysAgo(2),
    followUpAt: daysAgo(-1),
    createdAt: daysAgo(14),
  },
  {
    id: "c_3",
    name: "Elena Rossi",
    email: "elena@lumenlabs.co",
    company: "Lumen Labs",
    phone: "+1 (312) 555-0111",
    stage: "new",
    tags: ["Inbound", "SaaS"],
    notes: "Downloaded the workflow template pack. No reply yet.",
    score: 64,
    value: 6_000,
    source: "Content download",
    lastContactedAt: daysAgo(4),
    followUpAt: daysAgo(-3),
    createdAt: daysAgo(4),
  },
  {
    id: "c_4",
    name: "James Okafor",
    email: "james@brightpath.edu",
    company: "Brightpath Education",
    phone: "+1 (617) 555-0140",
    stage: "won",
    tags: ["Customer", "Business plan"],
    notes: "Closed Business plan. Kickoff scheduled with 4 departments.",
    score: 97,
    value: 49_000,
    source: "Referral",
    lastContactedAt: daysAgo(6),
    followUpAt: null,
    createdAt: daysAgo(32),
  },
  {
    id: "c_5",
    name: "Sarah Klein",
    email: "sarah@meridianhealth.com",
    company: "Meridian Health",
    phone: "+1 (646) 555-0177",
    stage: "contacted",
    tags: ["Healthcare", "Compliance"],
    notes: "Needs HIPAA review before pilot. Intro call went well.",
    score: 81,
    value: 18_000,
    source: "Partner",
    lastContactedAt: daysAgo(3),
    followUpAt: daysAgo(-4),
    createdAt: daysAgo(20),
  },
  {
    id: "c_6",
    name: "Tom Alvarez",
    email: "tom@vistro.io",
    company: "Vistro",
    phone: "+1 (512) 555-0195",
    stage: "qualified",
    tags: ["Agency", "High volume"],
    notes: "Agency wants white-label chatbot for 12 clients. Pricing call next week.",
    score: 88,
    value: 36_000,
    source: "Webinar",
    lastContactedAt: daysAgo(1),
    followUpAt: daysAgo(-5),
    createdAt: daysAgo(11),
  },
  {
    id: "c_7",
    name: "Ava Thompson",
    email: "ava@northgate.dev",
    company: "Northgate Dev",
    phone: "+1 (702) 555-0129",
    stage: "new",
    tags: ["Startup"],
    notes: "Small team, evaluating free plan. Nurture with onboarding content.",
    score: 41,
    value: 2_400,
    source: "Free signup",
    lastContactedAt: daysAgo(5),
    followUpAt: null,
    createdAt: daysAgo(5),
  },
  {
    id: "c_8",
    name: "Noah Berg",
    email: "noah@atlasworks.com",
    company: "Atlas Works",
    phone: "+1 (917) 555-0164",
    stage: "won",
    tags: ["Customer", "Expansion"],
    notes: "Expanded from Pro to Business. Interested in AI agents add-on.",
    score: 94,
    value: 29_000,
    source: "Customer",
    lastContactedAt: daysAgo(8),
    followUpAt: daysAgo(-9),
    createdAt: daysAgo(75),
  },
];

/* ------------------------------------------------------------------ */
/* Email                                                               */
/* ------------------------------------------------------------------ */

export const demoEmailLists: EmailList[] = [
  { id: "list_1", name: "Newsletter", contactCount: 8_420, description: "Weekly product and automation insights." },
  { id: "list_2", name: "Product trial users", contactCount: 1_284, description: "Active free-trial signups." },
  { id: "list_3", name: "Webinar registrants", contactCount: 2_106, description: "AI Automation Bootcamp attendees." },
  { id: "list_4", name: "Customers", contactCount: 642, description: "Paying customers across all plans." },
];

const newsletterHtml = `<h1>The automation edge</h1><p>Hi there,</p><p>This week we shipped <strong>AI agents with tool use</strong>, plus a faster workflow canvas. Here's what teams are building with it.</p><h2>5 workflows to steal</h2><ul><li>Inbound lead qualifier with AI scoring</li><li>Support triage that drafts replies</li><li>Weekly revenue digest from Stripe</li></ul><p>Happy automating,<br/>The AI Automation team</p>`;

export const demoCampaigns: Campaign[] = [
  {
    id: "cmp_1",
    name: "March Product Update",
    subject: "AI agents are here (and they use your tools)",
    type: "broadcast",
    status: "sent",
    templateHtml: newsletterHtml,
    audience: "Newsletter",
    recipients: 8_420,
    opens: 4_962,
    clicks: 1_137,
    sequence: [],
    sendAt: daysAgo(2),
    createdAt: daysAgo(5),
  },
  {
    id: "cmp_2",
    name: "Trial Activation Drip",
    subject: "Your first workflow in 4 minutes",
    type: "sequence",
    status: "sending",
    templateHtml:
      "<h1>Your first workflow in 4 minutes</h1><p>Pick a template, connect a tool, and press run. That's it. Reply if you want a hand.</p>",
    audience: "Product trial users",
    recipients: 1_284,
    opens: 812,
    clicks: 296,
    sequence: [
      { id: "s1", subject: "Your first workflow in 4 minutes", delayDays: 0, body: "Pick a template and press run." },
      { id: "s2", subject: "The 3 workflows every team starts with", delayDays: 2, body: "Here are the highest-ROI starting points." },
      { id: "s3", subject: "Want us to build it for you?", delayDays: 5, body: "Book a 20-minute setup call." },
    ],
    sendAt: null,
    createdAt: daysAgo(9),
  },
  {
    id: "cmp_3",
    name: "Webinar Invite — AI Agents",
    subject: "Live: build an AI agent that checks your calendar",
    type: "broadcast",
    status: "scheduled",
    templateHtml:
      "<h1>Build an AI agent, live</h1><p>Join us Thursday at 10am PT. We'll build a working agent from scratch in 30 minutes.</p>",
    audience: "Webinar registrants",
    recipients: 2_106,
    opens: 0,
    clicks: 0,
    sequence: [],
    sendAt: daysAgo(-3),
    createdAt: daysAgo(1),
  },
  {
    id: "cmp_4",
    name: "Win-back — 90 day inactive",
    subject: "We saved your workflows (they miss you)",
    type: "sequence",
    status: "draft",
    templateHtml:
      "<h1>Your workflows are still here</h1><p>Reactivate your workspace and get 500 bonus credits this month.</p>",
    audience: "Customers",
    recipients: 214,
    opens: 0,
    clicks: 0,
    sequence: [
      { id: "w1", subject: "We saved your workflows", delayDays: 0, body: "Reactivate for 500 bonus credits." },
      { id: "w2", subject: "A quick question", delayDays: 4, body: "What made you pause? One reply helps." },
    ],
    sendAt: null,
    createdAt: daysAgo(4),
  },
];

/* ------------------------------------------------------------------ */
/* Agents                                                              */
/* ------------------------------------------------------------------ */

export const demoAgents: Agent[] = [
  {
    id: "agent_sdr",
    name: "SDR Research Agent",
    goal: "Research inbound leads, enrich company data, score fit and draft a personalized first email.",
    model: "gpt-4o-mini",
    tools: ["web_search", "send_email"],
    status: "active",
    tasksCompleted: 186,
    creditsUsed: 1_860,
    createdAt: daysAgo(28),
  },
  {
    id: "agent_meeting",
    name: "Meeting Prep Agent",
    goal: "Before every customer call, gather recent company news, open deals and a suggested agenda.",
    model: "gpt-4o-mini",
    tools: ["web_search", "check_calendar"],
    status: "active",
    tasksCompleted: 94,
    creditsUsed: 940,
    createdAt: daysAgo(21),
  },
  {
    id: "agent_support",
    name: "Support Resolution Agent",
    goal: "Investigate support tickets, search the knowledge base, and send a resolution or escalation email.",
    model: "gpt-4o",
    tools: ["web_search", "send_email", "check_calendar"],
    status: "paused",
    tasksCompleted: 42,
    creditsUsed: 420,
    createdAt: daysAgo(35),
  },
];

export const demoAgentTasks: AgentTask[] = [
  {
    id: "task_1",
    agentId: "agent_sdr",
    input: "Research Priya Nair at Northstar Analytics and draft an intro.",
    output:
      "Northstar Analytics is a 220-person B2B data company that raised a $30M Series B last month. Likely evaluating automation for RevOps. Drafted a 92-word email referencing their analytics launch and offering a 15-minute workflow audit.",
    status: "success",
    creditsUsed: 10,
    steps: [
      { label: "Web search", detail: "Found 6 sources: funding announcement, careers page, blog.", status: "success" },
      { label: "Fit scoring", detail: "Score 92/100 — ICP match: B2B SaaS, 200-500 employees.", status: "success" },
      { label: "Draft email", detail: "Generated personalized intro with 1 CTA.", status: "success" },
    ],
    createdAt: daysAgo(0, 3),
  },
  {
    id: "task_2",
    agentId: "agent_meeting",
    input: "Prep me for the 2pm call with Harborline Logistics.",
    output:
      "Harborline announced a new Midwest distribution hub and is hiring 3 ops analysts. Their open deal is for invoice automation ($12k). Suggested agenda: current invoice volume, ERP integrations, security review, 30-day pilot.",
    status: "success",
    creditsUsed: 10,
    steps: [
      { label: "Calendar check", detail: "Confirmed 2:00–2:30pm with Marcus Webb + 2 guests.", status: "success" },
      { label: "Web search", detail: "Found expansion news and 3 open ops roles.", status: "success" },
      { label: "Agenda", detail: "Drafted 4-point agenda tied to open deal.", status: "success" },
    ],
    createdAt: daysAgo(1),
  },
  {
    id: "task_3",
    agentId: "agent_support",
    input: "Customer says workflow runs fail with a 429 from OpenAI.",
    output:
      "Likely provider rate limit. Recommended: switch the AI node to gpt-4o-mini, add a 2-second delay, and enable retry with backoff. Drafted a reply and created an escalation note.",
    status: "success",
    creditsUsed: 10,
    steps: [
      { label: "Knowledge search", detail: "Found 3 matching articles on rate limits.", status: "success" },
      { label: "Draft reply", detail: "Wrote resolution with 2 configuration steps.", status: "success" },
    ],
    createdAt: daysAgo(2),
  },
];

/* ------------------------------------------------------------------ */
/* Integrations                                                        */
/* ------------------------------------------------------------------ */

export const demoIntegrations: Integration[] = [
  { id: "int_openai", provider: "openai", status: "connected", accountLabel: "Acme Growth Labs · gpt-4o", connectedAt: daysAgo(60) },
  { id: "int_brevo", provider: "brevo", status: "connected", accountLabel: "maya@acmegrowth.io", connectedAt: daysAgo(45) },
  { id: "int_sheets", provider: "google_sheets", status: "connected", accountLabel: "maya@acmegrowth.io", connectedAt: daysAgo(30) },
  { id: "int_gmail", provider: "gmail", status: "disconnected", accountLabel: null, connectedAt: null },
  { id: "int_slack", provider: "slack", status: "connected", accountLabel: "#growth-alerts", connectedAt: daysAgo(22) },
  { id: "int_stripe", provider: "stripe", status: "disconnected", accountLabel: null, connectedAt: null },
  { id: "int_whatsapp", provider: "whatsapp", status: "disconnected", accountLabel: null, connectedAt: null },
];

/* ------------------------------------------------------------------ */
/* Activity                                                            */
/* ------------------------------------------------------------------ */

export const demoActivity: ActivityItem[] = [
  {
    id: "act_1",
    type: "workflow",
    title: "Inbound Lead Qualifier completed",
    description: "Lead scored 92 and routed to Priya's pipeline.",
    createdAt: daysAgo(0, 1),
    credits: 5,
  },
  {
    id: "act_2",
    type: "agent",
    title: "SDR Research Agent finished a task",
    description: "Drafted a personalized intro for Northstar Analytics.",
    createdAt: daysAgo(0, 3),
    credits: 10,
  },
  {
    id: "act_3",
    type: "chatbot",
    title: "Support Copilot resolved a conversation",
    description: "Visitor asked about Stripe billing. 4 messages, no escalation.",
    createdAt: daysAgo(0, 4),
    credits: 4,
  },
  {
    id: "act_4",
    type: "email",
    title: "March Product Update sent",
    description: "8,420 recipients · 58.9% open rate · 13.5% click rate.",
    createdAt: daysAgo(2),
  },
  {
    id: "act_5",
    type: "crm",
    title: "Deal moved to Qualified",
    description: "Northstar Analytics · $24,000 potential value.",
    createdAt: daysAgo(2, 5),
  },
  {
    id: "act_6",
    type: "workflow",
    title: "Support Triage & Reply failed once",
    description: "Slack webhook returned 503. Retried successfully after 30s.",
    createdAt: daysAgo(3),
    credits: 5,
  },
  {
    id: "act_7",
    type: "billing",
    title: "Pro plan renewed",
    description: "10,000 credits refilled for the new billing period.",
    createdAt: daysAgo(6),
  },
];

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

export const demoAnalytics: AnalyticsData = {
  usage: Array.from({ length: 14 }, (_, index) => {
    const day = 13 - index;
    const base = [412, 486, 532, 398, 611, 574, 642, 701, 688, 754, 802, 748, 866, 924][index] ?? 500;
    return {
      date: new Date(now - day * 86_400_000).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      credits: base,
      messages: Math.round(base * 0.62),
      emails: Math.round(base * 0.18),
      runs: Math.round(base / 8),
    };
  }),
  topWorkflows: [
    { id: "wf_demo_followup", name: "Abandoned Demo Follow-up", runs: 3_041, successRate: 92.7, credits: 812 },
    { id: "wf_lead_qualifier", name: "Inbound Lead Qualifier", runs: 1_284, successRate: 98.4, credits: 3_940 },
    { id: "wf_support_triage", name: "Support Triage & Reply", runs: 892, successRate: 96.1, credits: 1_506 },
    { id: "wf_invoice_chaser", name: "Invoice Chaser", runs: 466, successRate: 99.2, credits: 584 },
  ],
  creditBreakdown: [
    { name: "AI workflow nodes", value: 3_940, color: "#818cf8" },
    { name: "Chatbot messages", value: 1_624, color: "#a78bfa" },
    { name: "AI agents", value: 1_180, color: "#e879f9" },
    { name: "Lead scoring", value: 98, color: "#38bdf8" },
  ],
  totals: { credits: 6_842, messages: 18_420, emails: 42_680, runs: 5_683 },
};

export const demoStats = {
  creditsUsed: 6_842,
  creditsLimit: 10_000,
  activeWorkflows: 12,
  workflowLimit: 20,
  chatbotMessages: 18_420,
  emailsSent: 42_680,
  newsletterOpenRate: 58.9,
  responseTime: 1.2,
};

export const demoUsageSeries = demoAnalytics.usage;
