import type { PlanId } from "./plans";

/* ------------------------------------------------------------------ */
/* Identity & tenancy                                                  */
/* ------------------------------------------------------------------ */

export type MemberRole = "owner" | "admin" | "member";

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  avatarUrl?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  planId: PlanId;
  createdAt: string;
}

export interface CreditState {
  used: number;
  limit: number | null;
  remaining: number | null;
}

export interface WorkspaceContext {
  demo: boolean;
  user: SessionUser;
  workspace: Workspace;
  role: MemberRole;
  credits: CreditState;
}

/* ------------------------------------------------------------------ */
/* Workflows                                                           */
/* ------------------------------------------------------------------ */

export type WorkflowNodeKind = "trigger" | "action" | "ai" | "condition" | "delay" | "loop";

export interface WorkflowNodeData {
  label: string;
  kind: WorkflowNodeKind;
  subtype: string;
  description?: string;
  config: Record<string, string | number | boolean>;
  [key: string]: unknown;
}

export interface WorkflowNode {
  id: string;
  type: "ai-automation";
  position: { x: number; y: number };
  data: WorkflowNodeData;
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  label?: string;
  animated?: boolean;
}

export interface WorkflowDefinition {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
}

export type WorkflowStatus = "draft" | "active" | "paused";

export interface Workflow {
  id: string;
  name: string;
  description: string;
  status: WorkflowStatus;
  definition: WorkflowDefinition;
  runCount: number;
  successRate: number;
  creditsUsed: number;
  updatedAt: string;
}

export interface RunLogEntry {
  id: string;
  nodeId: string;
  label: string;
  status: "success" | "failed" | "running" | "skipped";
  message: string;
  durationMs: number;
  credits: number;
  timestamp: string;
}

export interface WorkflowRun {
  id: string;
  workflowId: string;
  status: "success" | "failed" | "running";
  trigger: string;
  startedAt: string;
  durationMs: number;
  creditsUsed: number;
  logs: RunLogEntry[];
}

/* ------------------------------------------------------------------ */
/* Chatbots                                                            */
/* ------------------------------------------------------------------ */

export interface Chatbot {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  personality: string;
  model: string;
  temperature: number;
  channels: { website: boolean; whatsapp: boolean; telegram: boolean };
  embedKey: string;
  status: "active" | "draft";
  conversations: number;
  messages: number;
  updatedAt: string;
}

export interface ChatbotDocument {
  id: string;
  chatbotId: string;
  name: string;
  sourceType: "pdf" | "docx" | "txt" | "url";
  sourceUrl?: string | null;
  chunkCount: number;
  status: "ready" | "processing" | "failed";
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
  credits?: number;
}

/* ------------------------------------------------------------------ */
/* CRM                                                                 */
/* ------------------------------------------------------------------ */

export type DealStage = "new" | "contacted" | "qualified" | "won" | "lost";

export interface Contact {
  id: string;
  name: string;
  email: string;
  company: string;
  phone: string;
  stage: DealStage;
  tags: string[];
  notes: string;
  score: number;
  value: number;
  source: string;
  lastContactedAt: string;
  followUpAt: string | null;
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/* Email campaigns                                                     */
/* ------------------------------------------------------------------ */

export interface Campaign {
  id: string;
  name: string;
  subject: string;
  type: "broadcast" | "sequence";
  status: "draft" | "scheduled" | "sending" | "sent" | "paused";
  templateHtml: string;
  audience: string;
  recipients: number;
  opens: number;
  clicks: number;
  sequence: { id: string; subject: string; delayDays: number; body: string }[];
  sendAt: string | null;
  createdAt: string;
}

export interface EmailList {
  id: string;
  name: string;
  contactCount: number;
  description: string;
}

/* ------------------------------------------------------------------ */
/* AI agents                                                           */
/* ------------------------------------------------------------------ */

export type AgentTool = "web_search" | "send_email" | "check_calendar";

export interface Agent {
  id: string;
  name: string;
  goal: string;
  model: string;
  tools: AgentTool[];
  status: "active" | "paused";
  tasksCompleted: number;
  creditsUsed: number;
  createdAt: string;
}

export interface AgentTask {
  id: string;
  agentId: string;
  input: string;
  output: string;
  status: "success" | "failed" | "running";
  creditsUsed: number;
  steps: { label: string; detail: string; status: "success" | "failed" }[];
  createdAt: string;
}

/* ------------------------------------------------------------------ */
/* Integrations & activity                                             */
/* ------------------------------------------------------------------ */

export type IntegrationProvider =
  | "openai"
  | "brevo"
  | "google_sheets"
  | "gmail"
  | "slack"
  | "stripe"
  | "whatsapp";

export interface Integration {
  id: string;
  provider: IntegrationProvider;
  status: "connected" | "disconnected";
  accountLabel?: string | null;
  connectedAt?: string | null;
}

export interface ActivityItem {
  id: string;
  type: "workflow" | "chatbot" | "email" | "crm" | "agent" | "billing";
  title: string;
  description: string;
  createdAt: string;
  credits?: number;
}

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

export interface DailyUsage {
  date: string;
  credits: number;
  messages: number;
  emails: number;
  runs: number;
}

export interface AnalyticsData {
  usage: DailyUsage[];
  topWorkflows: { id: string; name: string; runs: number; successRate: number; credits: number }[];
  creditBreakdown: { name: string; value: number; color: string }[];
  totals: { credits: number; messages: number; emails: number; runs: number };
}
