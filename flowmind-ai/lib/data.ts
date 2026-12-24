import "server-only";

import { createDbClient } from "./db/client";
import {
  demoActivity,
  demoAgents,
  demoAgentTasks,
  demoAnalytics,
  demoCampaigns,
  demoChatbotDocuments,
  demoChatbots,
  demoContacts,
  demoEmailLists,
  demoIntegrations,
  demoMembers,
  demoStats,
  demoWorkflows,
} from "./demo-data";
import type {
  ActivityItem,
  Agent,
  AgentTask,
  AnalyticsData,
  Campaign,
  Chatbot,
  ChatbotDocument,
  Contact,
  DailyUsage,
  EmailList,
  Integration,
  Workflow,
  WorkspaceContext,
} from "./types";
import { demoUsageSeries } from "./demo-data";

/**
 * Data access layer used by Server Components.
 *
 * Every loader returns seeded demo data when the workspace is in demo mode,
 * and queries MySQL (scoped by workspace_id) otherwise. Loaders are
 * deliberately fault-tolerant: a query error degrades to an empty/demo view
 * instead of a white screen.
 */

function client(ctx: WorkspaceContext) {
  if (ctx.demo) return null;
  return createDbClient();
}

/* ------------------------------------------------------------------ */
/* Dashboard                                                           */
/* ------------------------------------------------------------------ */

export interface DashboardData {
  stats: {
    creditsUsed: number;
    creditsLimit: number | null;
    activeWorkflows: number;
    workflowLimit: number | null;
    chatbotMessages: number;
    emailsSent: number;
    emailsThisMonth: number;
    openRate: number;
    runs: number;
  };
  usage: DailyUsage[];
  activity: ActivityItem[];
  recentWorkflows: Workflow[];
}

export async function getDashboardData(ctx: WorkspaceContext): Promise<DashboardData> {
  if (ctx.demo) {
    return {
      stats: {
        creditsUsed: ctx.credits.used,
        creditsLimit: ctx.credits.limit,
        activeWorkflows: demoStats.activeWorkflows,
        workflowLimit: demoStats.workflowLimit,
        chatbotMessages: demoStats.chatbotMessages,
        emailsSent: demoStats.emailsSent,
        emailsThisMonth: 8_420,
        openRate: demoStats.newsletterOpenRate,
        runs: demoAnalytics.totals.runs,
      },
      usage: demoUsageSeries,
      activity: demoActivity,
      recentWorkflows: demoWorkflows.slice(0, 4),
    };
  }

  const db = client(ctx);
  if (!db) throw new Error("db unavailable");

  try {
    const ws = ctx.workspace.id;
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);

    const [workflowsResult, messagesResult, sendsResult, monthSendsResult, activityResult, ledgerResult] = await Promise.all([
      db
        .from("workflows")
        .select("id, name, description, status, definition, run_count, success_rate, credits_used, updated_at")
        .eq("workspace_id", ws)
        .order("updated_at", { ascending: false }),
      db
        .from("messages")
        .select("*", { count: "exact", head: true })
        .eq("workspace_id", ws)
        .eq("role", "assistant"),
      db
        .from("email_sends")
        .select("*", { count: "exact", head: true })
        .eq("workspace_id", ws)
        .eq("status", "sent"),
      db
        .from("email_sends")
        .select("*", { count: "exact", head: true })
        .eq("workspace_id", ws)
        .eq("status", "sent")
        .gte("sent_at", `${new Date().toISOString().slice(0, 7)}-01T00:00:00Z`),
      db
        .from("activities")
        .select("id, type, title, description, created_at, metadata")
        .eq("workspace_id", ws)
        .order("created_at", { ascending: false })
        .limit(8),
      db
        .from("credits_ledger")
        .select("amount, reason, created_at")
        .eq("workspace_id", ws)
        .gte("created_at", new Date(Date.now() - 14 * 86_400_000).toISOString()),
    ]);

    const workflows: Workflow[] = (workflowsResult.data ?? []).map(mapWorkflow);
    const activeWorkflows = workflows.filter((workflow) => workflow.status === "active").length;

    const stats = {
      creditsUsed: ctx.credits.used,
      creditsLimit: ctx.credits.limit,
      activeWorkflows,
      workflowLimit: ctx.credits.limit === null ? null : planLimitFor(ctx),
      chatbotMessages: messagesResult.count ?? 0,
      emailsSent: sendsResult.count ?? 0,
      emailsThisMonth: monthSendsResult.count ?? 0,
      openRate: 0,
      runs: workflows.reduce((sum, workflow) => sum + workflow.runCount, 0),
    };

    return {
      stats,
      usage: buildUsage(ledgerResult.data ?? [], await recentEvents(db, ws)),
      activity: (activityResult.data ?? []).map(mapActivity),
      recentWorkflows: workflows.slice(0, 4),
    };
  } catch {
    return {
      stats: {
        creditsUsed: ctx.credits.used,
        creditsLimit: ctx.credits.limit,
        activeWorkflows: 0,
        workflowLimit: null,
        chatbotMessages: 0,
        emailsSent: 0,
        emailsThisMonth: 0,
        openRate: 0,
        runs: 0,
      },
      usage: demoUsageSeries.map((day) => ({ ...day, credits: 0, messages: 0, emails: 0, runs: 0 })),
      activity: [],
      recentWorkflows: [],
    };
  }
}

function planLimitFor(ctx: WorkspaceContext) {
  // Read from the plan catalogue without importing the Plan object twice.
  const limits: Record<string, number | null> = { free: 3, pro: 20, business: null };
  return limits[ctx.workspace.planId] ?? 3;
}

/** Messages, emails and workflow runs of the last 14 days, one row per event. */
async function recentEvents(db: NonNullable<ReturnType<typeof createDbClient>>, workspaceId: string) {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString();
  const [messages, emails, runs] = await Promise.all([
    db.from("messages").select("created_at").eq("workspace_id", workspaceId).eq("role", "assistant").gte("created_at", since),
    db.from("email_sends").select("sent_at").eq("workspace_id", workspaceId).eq("status", "sent").gte("sent_at", since),
    db.from("workflow_runs").select("started_at").eq("workspace_id", workspaceId).gte("started_at", since),
  ]);
  return {
    messages: (messages.data ?? []).map((row: any) => row.created_at as string),
    emails: (emails.data ?? []).map((row: any) => row.sent_at as string),
    runs: (runs.data ?? []).map((row: any) => row.started_at as string),
  };
}

function buildUsage(
  rows: { amount: number; created_at: string }[],
  events: Awaited<ReturnType<typeof recentEvents>>,
): DailyUsage[] {
  const days = 14;
  const buckets = new Map<string, DailyUsage>();
  for (let i = days - 1; i >= 0; i--) {
    const date = new Date(Date.now() - i * 86_400_000);
    const key = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    buckets.set(key, { date: key, credits: 0, messages: 0, emails: 0, runs: 0 });
  }
  rows.forEach((row) => {
    const key = new Date(row.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const bucket = buckets.get(key);
    // Only spending counts; grants and top-ups are positive.
    if (bucket && row.amount < 0) bucket.credits -= row.amount;
  });
  (["messages", "emails", "runs"] as const).forEach((kind) => {
    events[kind].forEach((at: string) => {
      const bucket = buckets.get(new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
      if (bucket) bucket[kind] += 1;
    });
  });
  return Array.from(buckets.values());
}

/* ------------------------------------------------------------------ */
/* Workflows                                                           */
/* ------------------------------------------------------------------ */

export async function getWorkflows(ctx: WorkspaceContext): Promise<Workflow[]> {
  if (ctx.demo) return demoWorkflows;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("workflows")
    .select("id, name, description, status, definition, run_count, success_rate, credits_used, updated_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("updated_at", { ascending: false });
  return (data ?? []).map(mapWorkflow);
}

export async function getWorkflow(ctx: WorkspaceContext, id: string): Promise<Workflow | null> {
  if (ctx.demo) return demoWorkflows.find((workflow) => workflow.id === id) ?? null;
  const db = client(ctx);
  if (!db) return null;
  const { data } = await db
    .from("workflows")
    .select("id, name, description, status, definition, run_count, success_rate, credits_used, updated_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  return data ? mapWorkflow(data) : null;
}

export function mapWorkflow(row: any): Workflow {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    status: row.status ?? "draft",
    definition: row.definition ?? { nodes: [], edges: [] },
    runCount: row.run_count ?? 0,
    successRate: Number(row.success_rate ?? 0),
    creditsUsed: row.credits_used ?? 0,
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Chatbots                                                            */
/* ------------------------------------------------------------------ */

export async function getChatbots(ctx: WorkspaceContext): Promise<Chatbot[]> {
  if (ctx.demo) return demoChatbots;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("chatbots")
    .select("id, name, description, system_prompt, personality, model, temperature, channels, embed_key, status, conversations_count, messages_count, updated_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("updated_at", { ascending: false });
  return (data ?? []).map(mapChatbot);
}

export async function getChatbot(ctx: WorkspaceContext, id: string): Promise<Chatbot | null> {
  if (ctx.demo) return demoChatbots.find((bot) => bot.id === id) ?? null;
  const db = client(ctx);
  if (!db) return null;
  const { data } = await db
    .from("chatbots")
    .select("id, name, description, system_prompt, personality, model, temperature, channels, embed_key, status, conversations_count, messages_count, updated_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  return data ? mapChatbot(data) : null;
}

export async function getChatbotDocuments(ctx: WorkspaceContext, chatbotId: string): Promise<ChatbotDocument[]> {
  if (ctx.demo) return demoChatbotDocuments.filter((doc) => doc.chatbotId === chatbotId);
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("chatbot_documents")
    .select("id, chatbot_id, name, source_type, source_url, chunk_count, status, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("chatbot_id", chatbotId)
    .order("created_at", { ascending: false });
  return (data ?? []).map((row: any) => ({
    id: row.id,
    chatbotId: row.chatbot_id,
    name: row.name,
    sourceType: row.source_type,
    sourceUrl: row.source_url,
    chunkCount: row.chunk_count ?? 0,
    status: row.status ?? "ready",
    createdAt: row.created_at,
  }));
}

function mapChatbot(row: any): Chatbot {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    systemPrompt: row.system_prompt ?? "",
    personality: row.personality ?? "",
    model: row.model ?? "gpt-4o-mini",
    temperature: Number(row.temperature ?? 0.3),
    channels: row.channels ?? { website: true, whatsapp: false, telegram: false },
    embedKey: row.embed_key ?? "",
    status: row.status ?? "draft",
    conversations: row.conversations_count ?? 0,
    messages: row.messages_count ?? 0,
    updatedAt: row.updated_at ?? new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* CRM                                                                 */
/* ------------------------------------------------------------------ */

export async function getContacts(ctx: WorkspaceContext): Promise<Contact[]> {
  if (ctx.demo) return demoContacts;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("contacts")
    .select("id, name, email, company, phone, stage, tags, notes, score, value, source, last_contacted_at, follow_up_at, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false });
  return (data ?? []).map((row: any) => ({
    id: row.id,
    name: row.name,
    email: row.email ?? "",
    company: row.company ?? "",
    phone: row.phone ?? "",
    stage: row.stage ?? "new",
    tags: row.tags ?? [],
    notes: row.notes ?? "",
    score: row.score ?? 0,
    value: Number(row.value ?? 0),
    source: row.source ?? "",
    lastContactedAt: row.last_contacted_at ?? row.created_at,
    followUpAt: row.follow_up_at,
    createdAt: row.created_at,
  }));
}

/* ------------------------------------------------------------------ */
/* Email                                                               */
/* ------------------------------------------------------------------ */

export async function getCampaigns(ctx: WorkspaceContext): Promise<Campaign[]> {
  if (ctx.demo) return demoCampaigns;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("campaigns")
    .select("id, name, subject, type, status, template_html, audience, recipients, opens, clicks, sequence, send_at, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false });
  return (data ?? []).map((row: any) => ({
    id: row.id,
    name: row.name,
    subject: row.subject ?? "",
    type: row.type ?? "broadcast",
    status: row.status ?? "draft",
    templateHtml: row.template_html ?? "",
    audience: row.audience ?? "All contacts",
    recipients: row.recipients ?? 0,
    opens: row.opens ?? 0,
    clicks: row.clicks ?? 0,
    sequence: row.sequence ?? [],
    sendAt: row.send_at,
    createdAt: row.created_at,
  }));
}

/**
 * Emails delivered in the current calendar month. Demo mode derives the number
 * from seeded sent campaigns so the plan meter matches the visible data.
 */
export async function getEmailUsage(ctx: WorkspaceContext): Promise<number> {
  if (ctx.demo) {
    return demoCampaigns
      .filter((campaign) => campaign.status === "sent")
      .reduce((sum, campaign) => sum + campaign.recipients, 0);
  }

  const db = client(ctx);
  if (!db) return 0;
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const { count } = await db
    .from("email_sends")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .eq("status", "sent")
    .gte("sent_at", monthStart.toISOString());
  return count ?? 0;
}

export async function getEmailLists(ctx: WorkspaceContext): Promise<EmailList[]> {
  if (ctx.demo) return demoEmailLists;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("contact_lists")
    .select("id, name, description")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: true });

  // MySQL has no embedded aggregate selects here, so count each list's members
  // with a second lightweight query. Lists are few (tens at most).
  const lists = (data ?? []) as { id: string; name: string; description: string | null }[];
  const counts = await Promise.all(
    lists.map(async (list) => {
      const { count } = await db
        .from("contact_list_members")
        .select("*", { count: "exact", head: true })
        .eq("list_id", list.id);
      return count ?? 0;
    }),
  );

  return lists.map((row, index) => ({
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    contactCount: counts[index] ?? 0,
  }));
}

/* ------------------------------------------------------------------ */
/* Agents                                                              */
/* ------------------------------------------------------------------ */

export async function getAgents(ctx: WorkspaceContext): Promise<Agent[]> {
  if (ctx.demo) return demoAgents;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("agents")
    .select("id, name, goal, model, tools, status, tasks_completed, credits_used, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false });
  return (data ?? []).map((row: any) => ({
    id: row.id,
    name: row.name,
    goal: row.goal ?? "",
    model: row.model ?? "gpt-4o-mini",
    tools: row.tools ?? [],
    status: row.status ?? "active",
    tasksCompleted: row.tasks_completed ?? 0,
    creditsUsed: row.credits_used ?? 0,
    createdAt: row.created_at,
  }));
}

export async function getAgent(ctx: WorkspaceContext, id: string): Promise<Agent | null> {
  if (ctx.demo) return demoAgents.find((agent) => agent.id === id) ?? null;
  const db = client(ctx);
  if (!db) return null;
  const { data } = await db
    .from("agents")
    .select("id, name, goal, model, tools, status, tasks_completed, credits_used, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    goal: data.goal ?? "",
    model: data.model ?? "gpt-4o-mini",
    tools: data.tools ?? [],
    status: data.status ?? "active",
    tasksCompleted: data.tasks_completed ?? 0,
    creditsUsed: data.credits_used ?? 0,
    createdAt: data.created_at,
  };
}

export async function getAgentTasks(ctx: WorkspaceContext, agentId?: string): Promise<AgentTask[]> {
  if (ctx.demo) {
    return agentId ? demoAgentTasks.filter((task) => task.agentId === agentId) : demoAgentTasks;
  }
  const db = client(ctx);
  if (!db) return [];
  let query = db
    .from("agent_tasks")
    .select("id, agent_id, input, output, status, credits_used, steps, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (agentId) query = query.eq("agent_id", agentId);
  const { data } = await query;
  return (data ?? []).map((row: any) => ({
    id: row.id,
    agentId: row.agent_id,
    input: row.input ?? "",
    output: row.output ?? "",
    status: row.status ?? "success",
    creditsUsed: row.credits_used ?? 0,
    steps: row.steps ?? [],
    createdAt: row.created_at,
  }));
}

/* ------------------------------------------------------------------ */
/* Integrations                                                        */
/* ------------------------------------------------------------------ */

export async function getIntegrations(ctx: WorkspaceContext): Promise<Integration[]> {
  if (ctx.demo) return demoIntegrations;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("integrations")
    .select("id, provider, status, account_label, connected_at")
    .eq("workspace_id", ctx.workspace.id);
  return (data ?? []).map((row: any) => ({
    id: row.id,
    provider: row.provider,
    status: row.status ?? "disconnected",
    accountLabel: row.account_label,
    connectedAt: row.connected_at,
  }));
}

/* ------------------------------------------------------------------ */
/* Analytics                                                           */
/* ------------------------------------------------------------------ */

export async function getAnalytics(ctx: WorkspaceContext): Promise<AnalyticsData> {
  if (ctx.demo) return demoAnalytics;
  const db = client(ctx);
  if (!db) return demoAnalytics;

  try {
    const ws = ctx.workspace.id;
    const [workflows, ledger, agents] = await Promise.all([
      db
        .from("workflows")
        .select("id, name, run_count, success_rate, credits_used")
        .eq("workspace_id", ws)
        .order("run_count", { ascending: false })
        .limit(5),
      db
        .from("credits_ledger")
        .select("amount, reason, created_at")
        .eq("workspace_id", ws)
        .gte("created_at", new Date(Date.now() - 14 * 86_400_000).toISOString()),
      db.from("agents").select("credits_used").eq("workspace_id", ws),
    ]);

    const usage = buildUsage(ledger.data ?? [], await recentEvents(db, ws));
    const totalCredits = usage.reduce((sum, day) => sum + day.credits, 0);
    const agentCredits = (agents.data ?? []).reduce((sum: number, row: any) => sum + (row.credits_used ?? 0), 0);

    const breakdownMap = new Map<string, number>();
    (ledger.data ?? []).forEach((row: any) => {
      const reason = String(row.reason ?? "other");
      breakdownMap.set(reason, (breakdownMap.get(reason) ?? 0) + Math.abs(row.amount));
    });

    const colors = ["#818cf8", "#a78bfa", "#e879f9", "#38bdf8", "#34d399"];
    let colorIndex = 0;
    const creditBreakdown = Array.from(breakdownMap.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([name, value]) => ({ name: labelReason(name), value, color: colors[colorIndex++ % colors.length] }));

    const topWorkflows: AnalyticsData["topWorkflows"] = (workflows.data ?? []).map((row: any) => ({
      id: row.id,
      name: row.name,
      runs: row.run_count ?? 0,
      successRate: Number(row.success_rate ?? 0),
      credits: row.credits_used ?? 0,
    }));

    return {
      usage,
      topWorkflows,
      creditBreakdown:
        creditBreakdown.length > 0
          ? creditBreakdown
          : [{ name: "AI workflow nodes", value: Math.max(0, agentCredits), color: "#818cf8" }],
      totals: {
        credits: totalCredits,
        messages: usage.reduce((sum, day) => sum + day.messages, 0),
        emails: usage.reduce((sum, day) => sum + day.emails, 0),
        runs: topWorkflows.reduce((sum, workflow) => sum + workflow.runs, 0),
      },
    };
  } catch {
    return demoAnalytics;
  }
}

function labelReason(reason: string) {
  const map: Record<string, string> = {
    chatbot_message: "Chatbot messages",
    ai_node_run: "AI workflow nodes",
    agent_task: "AI agents",
    ai_lead_score: "Lead scoring",
    embedding_job: "Knowledge base",
    email_send: "Email sends",
    seo_audit: "SEO audits",
  };
  return map[reason] ?? "Other AI actions";
}

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

export interface MemberRecord {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  status: "active" | "invited";
}

export async function getMembers(ctx: WorkspaceContext): Promise<MemberRecord[]> {
  if (ctx.demo) return demoMembers;
  const db = client(ctx);
  if (!db) return [];
  const { data } = await db
    .from("members")
    .select("id, full_name, email, role, status")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: true });
  return (data ?? []).map((row: any) => ({
    id: row.id,
    name: row.full_name ?? row.email,
    email: row.email,
    role: row.role,
    status: row.status === "invited" ? "invited" : "active",
  }));
}

function mapActivity(row: any): ActivityItem {
  return {
    id: row.id,
    type: row.type ?? "workflow",
    title: row.title,
    description: row.description ?? "",
    createdAt: row.created_at,
    credits: row.metadata?.credits,
  };
}
