import "server-only";

import type { AgentTool, Contact } from "./types";

/**
 * Small provider layer shared by chatbots, agents and lead scoring.
 *
 * Demo responses are deterministic and clearly simulated; connected mode makes
 * a real OpenAI call and throws a readable error when the key is missing. API
 * routes translate those errors into honest responses and never charge credits
 * for work that did not run.
 */

export interface ChatTurn {
  role: "system" | "user" | "assistant";
  content: string;
}

export function openAiConfigured() {
  return Boolean(process.env.OPENAI_API_KEY);
}

export async function openAiChat({
  messages,
  model = "gpt-4o-mini",
  temperature = 0.3,
  maxTokens = 600,
}: {
  messages: ChatTurn[];
  model?: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<string> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured. Add it to .env.local to run AI features.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, temperature, max_tokens: maxTokens, messages }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`OpenAI returned ${response.status}. ${detail.slice(0, 200)}`);
    }

    const json: any = await response.json();
    const text = json?.choices?.[0]?.message?.content;
    if (typeof text !== "string" || !text.trim()) {
      throw new Error("OpenAI returned an empty response.");
    }
    return text.trim();
  } finally {
    clearTimeout(timer);
  }
}

/** Deterministic demo reply that still feels specific to the question. */
export function demoChatbotReply({
  botName,
  userMessage,
  documentNames = [],
  history = [],
}: {
  botName: string;
  userMessage: string;
  documentNames?: string[];
  history?: ChatTurn[];
}) {
  const message = userMessage.toLowerCase();
  const knowledge = documentNames.length
    ? ` I checked ${documentNames.slice(0, 2).join(" and ")} in the knowledge base.`
    : "";

  if (/(price|pricing|cost|plan|billing|invoice|refund)/.test(message)) {
    return `Our Free plan starts at $0 with 1,000 credits, Pro is $19/month with 10,000 credits, and Business is $49/month with unlimited usage.${knowledge} In a live workspace I would confirm your current plan and surface the exact invoice from billing.`;
  }

  if (/(demo|book|call|meeting|sales)/.test(message)) {
    return `I can help you book a demo. The fastest path is the “Book a demo” button on the pricing page — pick a 20-minute slot and we'll send a calendar invite.${knowledge} Tell me your team size and I'll suggest the right plan before the call.`;
  }

  if (/(integrat|connect|slack|sheets|brevo|stripe|api)/.test(message)) {
    return `Yes — AI Automation connects to Slack, Google Sheets, Brevo, Stripe, Gmail and generic HTTP endpoints.${knowledge} Open Integrations, connect the provider, then add the matching action node to a workflow. API keys are stored server-side and never exposed to the browser.`;
  }

  if (/(credit|limit|usage|quota)/.test(message)) {
    return `Each chatbot message costs 1 credit, an AI workflow node costs 5, and an agent task costs 10.${knowledge} When the balance reaches zero, AI actions pause before they run and you'll see an upgrade prompt — nothing is charged for blocked work.`;
  }

  if (/(hi|hello|hey|help|support)/.test(message)) {
    const turn = history.length > 0 ? "Welcome back. " : "";
    return `${turn}Hi! I'm ${botName}. I can answer product questions, explain pricing, help with integrations, or connect you with a human.${knowledge} What are you trying to automate?`;
  }

  if (/(cancel|delete|close my account|unsubscribe)/.test(message)) {
    return `I can point you to the right place: owners can cancel from Billing → Manage plan, and data export is available before cancellation.${knowledge} I won't make account changes in this demo — a human from support will confirm anything destructive.`;
  }

  return `Here's what I can tell you from the workspace knowledge: ${knowledge || "the seeded demo docs don't cover this exact question."} In short, AI Automation is built for teams that want AI workflows, chatbots, campaigns and agents in one place. Want me to connect you with a specialist for the details?`;
}

/** Simulated agent trace used by demo mode. */
export function demoAgentRun({
  agentName,
  goal,
  tools,
  input,
}: {
  agentName: string;
  goal: string;
  tools: AgentTool[];
  input: string;
}) {
  const steps: { label: string; detail: string; status: "success" | "failed" }[] = [
    {
      label: "Plan",
      detail: `Broke the request into ${Math.max(2, tools.length + 1)} steps against the goal: ${goal}`,
      status: "success",
    },
  ];

  if (tools.includes("web_search")) {
    steps.push({
      label: "Web search",
      detail: "Simulated 5 sources and kept the 2 most relevant facts (demo workspace).",
      status: "success",
    });
  }
  if (tools.includes("check_calendar")) {
    steps.push({
      label: "Calendar",
      detail: "Simulated checking availability and found two 30-minute openings this week.",
      status: "success",
    });
  }
  if (tools.includes("send_email")) {
    steps.push({
      label: "Draft email",
      detail: "Drafted a short outreach email with one clear call to action. Not sent in demo mode.",
      status: "success",
    });
  }

  steps.push({
    label: "Synthesize",
    detail: "Combined tool output into a final answer for the requester.",
    status: "success",
  });

  const output = `${agentName} completed the task for: “${input.slice(0, 160)}”.\n\nFindings: the request matches your saved goal — ${goal.slice(0, 140)}. In demo mode the tools are simulated, so treat the details as illustrative. Next best action: review the drafted response, confirm the facts, then enable the real integration for live results.`;

  return { output, steps };
}

/** Deterministic 0-100 lead score with a human-readable reason. */
export function demoLeadScore(contact: Pick<Contact, "name" | "company" | "email" | "value" | "stage" | "tags" | "notes">) {
  let score = 45;
  const reasons: string[] = [];

  if (contact.value >= 30_000) {
    score += 25;
    reasons.push("high deal value");
  } else if (contact.value >= 12_000) {
    score += 15;
    reasons.push("solid deal value");
  } else if (contact.value > 0) {
    score += 5;
    reasons.push("early-stage value");
  }

  if (contact.stage === "qualified") {
    score += 12;
    reasons.push("already qualified");
  } else if (contact.stage === "contacted") {
    score += 8;
    reasons.push("active conversation");
  } else if (contact.stage === "won") {
    score += 18;
    reasons.push("existing customer");
  } else if (contact.stage === "lost") {
    score -= 20;
    reasons.push("previously lost");
  }

  if (contact.tags.some((tag) => /enterprise|business|high volume/i.test(tag))) {
    score += 10;
    reasons.push("enterprise intent");
  }
  if (/security|compliance|hipaa|soc 2/i.test(contact.notes)) {
    score += 6;
    reasons.push("compliance review underway");
  }
  if (/(gmail|yahoo|hotmail)\./i.test(contact.email)) {
    score -= 4;
    reasons.push("personal email domain");
  }

  const average = contact.name.split("").reduce((sum, char) => sum + char.charCodeAt(0), 0) % 7;
  score = Math.max(12, Math.min(98, score + average));
  const tier = score >= 80 ? "hot" : score >= 60 ? "warm" : "cold";

  return {
    score,
    tier,
    reason: `Demo score ${score}/100 (${tier}) based on ${reasons.length ? reasons.join(", ") : "limited data"}. Update the contact's notes and deal value for a sharper score.`,
  };
}
