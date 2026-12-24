import type { WorkflowDefinition, WorkflowNode, WorkflowNodeData, WorkflowNodeKind } from "./types";

/**
 * Starter definitions shown in the "Create workflow" dialog.
 *
 * These live outside `demo-data` so the API can seed a real workflow without
 * importing the whole demo dataset.
 */

function node(
  id: string,
  kind: WorkflowNodeKind,
  subtype: string,
  label: string,
  x: number,
  y: number,
  config: Record<string, string | number | boolean> = {},
  description = "",
): WorkflowNode {
  return {
    id,
    type: "ai-automation",
    position: { x, y },
    data: { label, kind, subtype, description, config } satisfies WorkflowNodeData,
  };
}

function blank(): WorkflowDefinition {
  return {
    nodes: [node("trigger-1", "trigger", "webhook", "New lead webhook", 60, 180, { method: "POST", path: "/hooks/lead" })],
    edges: [],
  };
}

function leadQualifier(): WorkflowDefinition {
  return {
    nodes: [
      node("trigger-1", "trigger", "webhook", "New lead webhook", 0, 160, { method: "POST", path: "/hooks/lead" }),
      node("ai-1", "ai", "gpt_prompt", "Score & summarize lead", 320, 160, {
        model: "gpt-4o-mini",
        prompt:
          "Score this lead from 0-100 based on company size, budget and intent. Return JSON with score, tier and a one-line summary.",
        temperature: 0.2,
      }),
      node("cond-1", "condition", "branch", "Score ≥ 70?", 640, 160, { field: "ai.score", operator: ">=", value: "70" }),
      node("crm-1", "action", "crm_contact", "Add to CRM pipeline", 960, 60, { pipeline: "New", owner: "round_robin" }),
      node("email-1", "action", "send_email", "Send intro sequence", 960, 280, {
        template: "Hot lead intro",
        from: "sales@company.com",
        to: "{{contact.email}}",
      }),
      node("delay-1", "delay", "wait", "Wait 2 days", 1280, 60, { amount: "2", unit: "days" }),
    ],
    edges: [
      { id: "e1", source: "trigger-1", target: "ai-1", animated: true },
      { id: "e2", source: "ai-1", target: "cond-1", animated: true },
      { id: "e3", source: "cond-1", target: "crm-1", sourceHandle: "true", label: "Yes" },
      { id: "e4", source: "cond-1", target: "email-1", sourceHandle: "false", label: "No" },
      { id: "e5", source: "crm-1", target: "delay-1" },
    ],
  };
}

function supportTriage(): WorkflowDefinition {
  return {
    nodes: [
      node("trigger-1", "trigger", "form_submit", "Support form submitted", 0, 160, { form: "Contact us" }),
      node("ai-1", "ai", "gpt_prompt", "Classify & draft reply", 320, 160, {
        model: "gpt-4o-mini",
        prompt: "Classify this support ticket by priority and draft a helpful reply. Never invent policy.",
        temperature: 0.4,
      }),
      node("cond-1", "condition", "branch", "Urgent?", 640, 160, { field: "ai.priority", operator: "=", value: "high" }),
      node("slack-1", "action", "http_request", "Notify Slack channel", 960, 60, {
        method: "POST",
        url: "https://hooks.slack.com/services/replace-me",
      }),
      node("email-1", "action", "send_email", "Send acknowledgement", 960, 280, {
        template: "Support acknowledgement",
        to: "{{contact.email}}",
      }),
    ],
    edges: [
      { id: "e1", source: "trigger-1", target: "ai-1", animated: true },
      { id: "e2", source: "ai-1", target: "cond-1", animated: true },
      { id: "e3", source: "cond-1", target: "slack-1", sourceHandle: "true", label: "Yes" },
      { id: "e4", source: "cond-1", target: "email-1", sourceHandle: "false", label: "No" },
    ],
  };
}

function weeklyDigest(): WorkflowDefinition {
  return {
    nodes: [
      node("trigger-1", "trigger", "schedule", "Every Monday 9am", 0, 160, { cron: "0 9 * * 1", timezone: "UTC" }),
      node("http-1", "action", "http_request", "Pull revenue data", 320, 160, {
        method: "GET",
        url: "https://api.example.com/revenue",
      }),
      node("ai-1", "ai", "gpt_prompt", "Write executive summary", 640, 160, {
        model: "gpt-4o-mini",
        prompt: "Summarize this week's revenue, highlight anomalies, and suggest one action.",
        temperature: 0.3,
      }),
      node("email-1", "action", "send_email", "Email leadership team", 960, 160, {
        template: "Weekly revenue digest",
        to: "leadership@company.com",
      }),
    ],
    edges: [
      { id: "e1", source: "trigger-1", target: "http-1", animated: true },
      { id: "e2", source: "http-1", target: "ai-1", animated: true },
      { id: "e3", source: "ai-1", target: "email-1", animated: true },
    ],
  };
}

export interface WorkflowTemplate {
  id: string;
  name: string;
  description: string;
  category: "blank" | "sales" | "support" | "ops";
  definition: WorkflowDefinition;
}

export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "blank",
    name: "Blank workflow",
    description: "Start from a single webhook trigger and build your own path.",
    category: "blank",
    definition: blank(),
  },
  {
    id: "lead-qualifier",
    name: "Inbound Lead Qualifier",
    description: "AI-score inbound leads, route hot ones to CRM and enrol the rest in follow-up.",
    category: "sales",
    definition: leadQualifier(),
  },
  {
    id: "support-triage",
    name: "Support Triage & Reply",
    description: "Classify tickets, escalate urgent issues and send an acknowledgement.",
    category: "support",
    definition: supportTriage(),
  },
  {
    id: "weekly-digest",
    name: "Weekly Revenue Digest",
    description: "Pull metrics on a schedule, ask AI for an executive summary and email it.",
    category: "ops",
    definition: weeklyDigest(),
  },
];

export function getTemplate(id: string | undefined) {
  return WORKFLOW_TEMPLATES.find((template) => template.id === id) ?? WORKFLOW_TEMPLATES[0];
}

/** Lightweight metadata for client dialogs (no full definitions in the bundle). */
export const TEMPLATE_SUMMARIES = WORKFLOW_TEMPLATES.map((template) => ({
  id: template.id,
  name: template.name,
  description: template.description,
  category: template.category,
  nodeCount: template.definition.nodes.length,
  aiNodeCount: template.definition.nodes.filter((item) => item.data.kind === "ai").length,
}));
