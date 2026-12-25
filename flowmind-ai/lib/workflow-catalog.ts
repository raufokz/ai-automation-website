import {
  Bot,
  BrainCircuit,
  Clock,
  Database,
  GitBranch,
  Globe,
  Inbox,
  ListChecks,
  Mail,
  MessageSquare,
  RefreshCw,
  Repeat,
  Send,
  Sheet,
  Sparkles,
  Timer,
  Webhook,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { WorkflowNodeData, WorkflowNodeKind } from "./types";

export interface NodeDefinition {
  kind: WorkflowNodeKind;
  subtype: string;
  label: string;
  description: string;
  icon: LucideIcon;
  config: Record<string, string | number | boolean>;
  credits: number;
}

export interface NodeCategory {
  label: string;
  hint: string;
  items: NodeDefinition[];
}

export const NODE_CATEGORIES: NodeCategory[] = [
  {
    label: "Triggers",
    hint: "What starts this workflow",
    items: [
      {
        kind: "trigger",
        subtype: "webhook",
        label: "Webhook",
        description: "Start when an HTTP request hits your URL",
        icon: Webhook,
        config: { method: "POST", path: "/hooks/lead" },
        credits: 0,
      },
      {
        kind: "trigger",
        subtype: "schedule",
        label: "Schedule",
        description: "Run on a cron schedule",
        icon: Clock,
        config: { cron: "0 9 * * 1", timezone: "UTC" },
        credits: 0,
      },
      {
        kind: "trigger",
        subtype: "form_submit",
        label: "Form submit",
        description: "Start when your website form posts to its URL",
        icon: Inbox,
        config: { form: "Contact us" },
        credits: 0,
      },
      {
        kind: "trigger",
        subtype: "email_received",
        label: "Email received",
        description: "Start when an inbound-email service posts to your URL",
        icon: Mail,
        config: { inbox: "hello@company.com" },
        credits: 0,
      },
    ],
  },
  {
    label: "Actions",
    hint: "Do something in your stack",
    items: [
      {
        kind: "action",
        subtype: "send_email",
        label: "Send email",
        description: "Send a transactional or sequence email",
        icon: Send,
        config: { template: "Welcome email", message: "Hi {{contact.name}}, thanks for getting in touch.", to: "{{contact.email}}" },
        credits: 0,
      },
      {
        kind: "action",
        subtype: "google_sheet",
        label: "Update Google Sheet",
        description: "Append or update a row in a spreadsheet",
        icon: Sheet,
        config: { spreadsheet: "Leads", sheet: "Sheet1", operation: "append", scriptUrl: "" },
        credits: 0,
      },
      {
        kind: "action",
        subtype: "crm_contact",
        label: "Add CRM contact",
        description: "Create or update a contact in your pipeline",
        icon: Database,
        config: { pipeline: "New", owner: "round_robin", email: "{{contact.email}}" },
        credits: 0,
      },
      {
        kind: "action",
        subtype: "slack_message",
        label: "Slack message",
        description: "Post to a channel with a free incoming webhook",
        icon: MessageSquare,
        config: { webhookUrl: "", message: "New lead: {{contact.email}}" },
        credits: 0,
      },
      {
        kind: "action",
        subtype: "create_task",
        label: "Create task",
        description: "Add a task to your Projects board",
        icon: ListChecks,
        config: { title: "Follow up with {{contact.name}}", description: "" },
        credits: 0,
      },
      {
        kind: "action",
        subtype: "http_request",
        label: "HTTP request",
        description: "Call any API with a custom request",
        icon: Globe,
        config: { method: "POST", url: "https://api.example.com/hook", body: "{}" },
        credits: 0,
      },
    ],
  },
  {
    label: "AI",
    hint: "Reason over your data",
    items: [
      {
        kind: "ai",
        subtype: "gpt_prompt",
        label: "AI prompt",
        description: "Generate, classify or extract with an LLM",
        icon: Sparkles,
        config: {
          model: "auto",
          prompt:
            "You are an expert assistant. Analyze the input and return a concise, structured result.",
          temperature: 0.3,
          outputVariable: "ai.result",
        },
        credits: 5,
      },
    ],
  },
  {
    label: "Logic",
    hint: "Control the flow",
    items: [
      {
        kind: "condition",
        subtype: "branch",
        label: "Condition",
        description: "Branch when a value matches",
        icon: GitBranch,
        config: { field: "ai.score", operator: ">=", value: "70" },
        credits: 0,
      },
      {
        kind: "delay",
        subtype: "wait",
        label: "Delay",
        description: "Pause before the next step",
        icon: Timer,
        config: { amount: "1", unit: "hours" },
        credits: 0,
      },
      {
        kind: "loop",
        subtype: "for_each",
        label: "Loop",
        description: "Repeat steps for each item",
        icon: Repeat,
        config: { items: "trigger.items", maxIterations: "50" },
        credits: 0,
      },
    ],
  },
];

export const ALL_NODE_DEFINITIONS = NODE_CATEGORIES.flatMap((category) => category.items);

export function findNodeDefinition(subtype: string) {
  return ALL_NODE_DEFINITIONS.find((definition) => definition.subtype === subtype) ?? ALL_NODE_DEFINITIONS[0];
}

export const KIND_STYLES: Record<
  WorkflowNodeKind,
  { label: string; icon: LucideIcon; border: string; bg: string; text: string; dot: string }
> = {
  trigger: {
    label: "Trigger",
    icon: Zap,
    border: "border-sky-400/25",
    bg: "bg-sky-500/[0.08]",
    text: "text-sky-300",
    dot: "bg-sky-400",
  },
  action: {
    label: "Action",
    icon: Send,
    border: "border-indigo-400/25",
    bg: "bg-indigo-500/[0.08]",
    text: "text-indigo-300",
    dot: "bg-indigo-400",
  },
  ai: {
    label: "AI",
    icon: BrainCircuit,
    border: "border-violet-400/25",
    bg: "bg-violet-500/[0.08]",
    text: "text-violet-300",
    dot: "bg-violet-400",
  },
  condition: {
    label: "Condition",
    icon: GitBranch,
    border: "border-amber-400/25",
    bg: "bg-amber-500/[0.08]",
    text: "text-amber-300",
    dot: "bg-amber-400",
  },
  delay: {
    label: "Delay",
    icon: Timer,
    border: "border-slate-400/25",
    bg: "bg-slate-500/[0.08]",
    text: "text-slate-300",
    dot: "bg-slate-400",
  },
  loop: {
    label: "Loop",
    icon: Repeat,
    border: "border-emerald-400/25",
    bg: "bg-emerald-500/[0.08]",
    text: "text-emerald-300",
    dot: "bg-emerald-400",
  },
};

export function defaultNodeData(definition: NodeDefinition, label?: string): WorkflowNodeData {
  return {
    label: label ?? definition.label,
    kind: definition.kind,
    subtype: definition.subtype,
    description: definition.description,
    config: { ...definition.config },
  };
}
