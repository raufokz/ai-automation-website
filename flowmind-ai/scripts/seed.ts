import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import mysql from "mysql2/promise";
import {
  demoActivity,
  demoAgents,
  demoAgentTasks,
  demoCampaigns,
  demoChatbotDocuments,
  demoChatbots,
  demoContacts,
  demoEmailLists,
  demoIntegrations,
  demoWorkflows,
} from "../lib/demo-data";
import { dbSettings, loadEnv } from "./env";

/**
 * Seed the FlowMind database with the same content the demo workspace shows.
 *
 * Usage: npm run db:seed
 *
 * The seed is idempotent: it removes the seeded workspace and demo users first,
 * so re-running always produces the same starting state. It never touches other
 * workspaces. Seeded owner login: maya@acmegrowth.io / Flowmind2026!
 */

const WORKSPACE_ID = "bbbbbbbb-0000-4000-8000-000000000001";
const PRO_PLAN_ID = "00000000-0000-0000-0000-000000000002";

const USERS = [
  {
    id: "aaaaaaaa-0000-4000-8000-000000000001",
    email: "maya@acmegrowth.io",
    name: "Maya Chen",
    password: "Flowmind2026!",
    role: "owner" as const,
    status: "active" as const,
  },
  {
    id: "aaaaaaaa-0000-4000-8000-000000000002",
    email: "dev@acmegrowth.io",
    name: "Dev Patel",
    password: null,
    role: "admin" as const,
    status: "active" as const,
  },
  {
    id: "aaaaaaaa-0000-4000-8000-000000000003",
    email: "sofia@acmegrowth.io",
    name: "Sofia Ramirez",
    password: null,
    role: "member" as const,
    status: "active" as const,
  },
  {
    id: "aaaaaaaa-0000-4000-8000-000000000004",
    email: "liam@acmegrowth.io",
    name: "Liam O'Connor",
    password: null,
    role: "member" as const,
    status: "invited" as const,
  },
];

const MAYA_ID = USERS[0].id;

type Row = Record<string, unknown>;

function pad(value: number) {
  return value < 10 ? `0${value}` : String(value);
}

function sqlDateTime(value: string | Date) {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

function sqlValue(value: unknown) {
  if (value === undefined) return undefined;
  if (value instanceof Date) return sqlDateTime(value);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return sqlDateTime(value);
  if (typeof value === "boolean") return value ? 1 : 0;
  if (value !== null && typeof value === "object") return JSON.stringify(value);
  return value;
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${hash}`;
}

async function insert(conn: mysql.Connection, table: string, row: Row) {
  const columns: string[] = [];
  const params: unknown[] = [];
  for (const [key, value] of Object.entries(row)) {
    if (value === undefined) continue;
    columns.push(`\`${key}\``);
    params.push(sqlValue(value));
  }
  const placeholders = columns.map(() => "?").join(", ");
  await conn.query(`INSERT INTO \`${table}\` (${columns.join(", ")}) VALUES (${placeholders})`, params);
}

const now = Date.now();
const daysAgo = (days: number, hourOffset = 0) =>
  new Date(now - days * 86_400_000 - hourOffset * 3_600_000).toISOString();

/**
 * A timestamp inside the current calendar month (UTC), `t` ∈ [0, 1] between
 * the first instant of the month and now. Credit usage is summed from the
 * month start, so seeding with this keeps the demo dashboard's "used this
 * month" figure stable no matter which day the seed is run.
 */
const monthStart = Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth(), 1);
function withinMonth(t: number) {
  const clamped = Math.max(0, Math.min(1, t));
  return new Date(monthStart + clamped * (now - monthStart)).toISOString();
}

async function main() {
  loadEnv();
  const settings = dbSettings();

  console.log(`→ Seeding \`${settings.database}\` at ${settings.host}:${settings.port}`);
  const conn = await mysql.createConnection({
    host: settings.host,
    port: settings.port,
    user: settings.user,
    password: settings.password,
    database: settings.database,
    multipleStatements: false,
  });

  try {
    await conn.beginTransaction();

    // Reset only the seeded data (cascades remove all child rows).
    await conn.query("DELETE FROM workspaces WHERE id = ?", [WORKSPACE_ID]);
    await conn.query(
      `DELETE FROM users WHERE email IN (${USERS.map(() => "?").join(", ")})`,
      USERS.map((user) => user.email),
    );
    await conn.query(
      `DELETE FROM magic_links WHERE email IN (${USERS.map(() => "?").join(", ")})`,
      USERS.map((user) => user.email),
    );

    // Users
    for (const user of USERS) {
      await insert(conn, "users", {
        id: user.id,
        email: user.email,
        name: user.name,
        password_hash: user.password ? hashPassword(user.password) : null,
        email_verified_at: daysAgo(90),
        created_at: daysAgo(190),
        updated_at: daysAgo(1),
      });
    }

    // Workspace + memberships
    await insert(conn, "workspaces", {
      id: WORKSPACE_ID,
      name: "Acme Growth Labs",
      slug: "acme-growth-labs",
      created_at: daysAgo(190),
      updated_at: daysAgo(1),
    });

    for (const [index, user] of USERS.entries()) {
      await insert(conn, "members", {
        id: `dddddddd-0000-4000-8000-00000000000${index + 1}`,
        workspace_id: WORKSPACE_ID,
        user_id: user.id,
        email: user.email,
        full_name: user.name,
        role: user.role,
        status: user.status,
        invited_by: user.id === MAYA_ID ? null : MAYA_ID,
        created_at: daysAgo(180 - index * 20),
        updated_at: daysAgo(1),
      });
    }

    // Pro subscription
    await insert(conn, "subscriptions", {
      id: "cccccccc-0000-4000-8000-000000000001",
      workspace_id: WORKSPACE_ID,
      plan_id: PRO_PLAN_ID,
      status: "active",
      current_period_end: daysAgo(-18),
      created_at: daysAgo(30),
      updated_at: daysAgo(1),
    });

    // Current-month credit usage: 13 × 480 + 602 = 6,842 credits. Every row is
    // placed inside the current calendar month so the meter is stable.
    for (let i = 13; i >= 1; i--) {
      await insert(conn, "credits_ledger", {
        id: randomUUID(),
        workspace_id: WORKSPACE_ID,
        amount: -480,
        reason: "ai_node_run",
        metadata: {},
        created_at: withinMonth(i / 14),
      });
    }
    await insert(conn, "credits_ledger", {
      id: randomUUID(),
      workspace_id: WORKSPACE_ID,
      amount: -602,
      reason: "chatbot_message",
      metadata: { seeded: true },
      created_at: withinMonth(0.99),
    });

    // Workflows
    for (const [index, workflow] of demoWorkflows.entries()) {
      await insert(conn, "workflows", {
        id: workflow.id,
        workspace_id: WORKSPACE_ID,
        name: workflow.name,
        description: workflow.description,
        status: workflow.status,
        definition: workflow.definition,
        run_count: workflow.runCount,
        success_rate: workflow.successRate,
        credits_used: workflow.creditsUsed,
        last_run_at: workflow.runCount > 0 ? workflow.updatedAt : null,
        created_by: MAYA_ID,
        created_at: daysAgo(150 - index * 8),
        updated_at: workflow.updatedAt,
      });
    }

    // Chatbots + knowledge documents
    for (const [index, bot] of demoChatbots.entries()) {
      await insert(conn, "chatbots", {
        id: bot.id,
        workspace_id: WORKSPACE_ID,
        name: bot.name,
        description: bot.description,
        system_prompt: bot.systemPrompt,
        personality: bot.personality,
        model: bot.model,
        temperature: bot.temperature,
        channels: bot.channels,
        embed_key: bot.embedKey,
        status: bot.status,
        conversations_count: bot.conversations,
        messages_count: bot.messages,
        created_by: MAYA_ID,
        created_at: daysAgo(120 - index * 10),
        updated_at: bot.updatedAt,
      });
    }
    for (const doc of demoChatbotDocuments) {
      await insert(conn, "chatbot_documents", {
        id: doc.id,
        workspace_id: WORKSPACE_ID,
        chatbot_id: doc.chatbotId,
        name: doc.name,
        source_type: doc.sourceType,
        source_url: doc.sourceUrl,
        chunk_count: doc.chunkCount,
        status: doc.status,
        created_by: MAYA_ID,
        created_at: doc.createdAt,
      });
    }

    // CRM contacts
    for (const contact of demoContacts) {
      await insert(conn, "contacts", {
        id: contact.id,
        workspace_id: WORKSPACE_ID,
        name: contact.name,
        email: contact.email,
        company: contact.company,
        phone: contact.phone,
        stage: contact.stage,
        tags: contact.tags,
        notes: contact.notes,
        score: contact.score,
        value: contact.value,
        source: contact.source,
        last_contacted_at: contact.lastContactedAt,
        follow_up_at: contact.followUpAt,
        created_by: MAYA_ID,
        created_at: contact.createdAt,
        updated_at: contact.createdAt,
      });
    }

    // Email lists + memberships
    const listMembership: Record<string, string[]> = {
      list_1: demoContacts.map((contact) => contact.id),
      list_2: ["c_1", "c_2", "c_3", "c_5", "c_6"],
      list_3: ["c_2", "c_3", "c_6", "c_7"],
      list_4: ["c_4", "c_8"],
    };
    for (const [index, list] of demoEmailLists.entries()) {
      await insert(conn, "contact_lists", {
        id: list.id,
        workspace_id: WORKSPACE_ID,
        name: list.name,
        description: list.description,
        created_at: daysAgo(160 - index * 10),
      });
      for (const contactId of listMembership[list.id] ?? []) {
        await insert(conn, "contact_list_members", { list_id: list.id, contact_id: contactId });
      }
    }

    // Campaigns
    for (const campaign of demoCampaigns) {
      await insert(conn, "campaigns", {
        id: campaign.id,
        workspace_id: WORKSPACE_ID,
        name: campaign.name,
        subject: campaign.subject,
        type: campaign.type,
        status: campaign.status,
        template_html: campaign.templateHtml,
        audience: campaign.audience,
        recipients: campaign.recipients,
        opens: campaign.opens,
        clicks: campaign.clicks,
        sequence: campaign.sequence,
        send_at: campaign.sendAt,
        created_by: MAYA_ID,
        created_at: campaign.createdAt,
        updated_at: campaign.createdAt,
      });
    }

    // Agents + recent tasks
    for (const agent of demoAgents) {
      await insert(conn, "agents", {
        id: agent.id,
        workspace_id: WORKSPACE_ID,
        name: agent.name,
        goal: agent.goal,
        model: agent.model,
        tools: agent.tools,
        status: agent.status,
        tasks_completed: agent.tasksCompleted,
        credits_used: agent.creditsUsed,
        created_by: MAYA_ID,
        created_at: agent.createdAt,
        updated_at: daysAgo(1),
      });
    }
    for (const task of demoAgentTasks) {
      await insert(conn, "agent_tasks", {
        id: task.id,
        workspace_id: WORKSPACE_ID,
        agent_id: task.agentId,
        input: task.input,
        output: task.output,
        status: task.status,
        credits_used: task.creditsUsed,
        steps: task.steps,
        created_by: MAYA_ID,
        created_at: task.createdAt,
      });
    }

    // Integrations
    for (const integration of demoIntegrations) {
      await insert(conn, "integrations", {
        id: integration.id,
        workspace_id: WORKSPACE_ID,
        provider: integration.provider,
        status: integration.status,
        account_label: integration.accountLabel,
        connected_at: integration.connectedAt,
        created_at: daysAgo(90),
        updated_at: daysAgo(2),
      });
    }

    // Activity feed
    for (const item of demoActivity) {
      await insert(conn, "activities", {
        id: item.id,
        workspace_id: WORKSPACE_ID,
        type: item.type,
        title: item.title,
        description: item.description,
        metadata: item.credits ? { credits: item.credits } : {},
        created_at: item.createdAt,
      });
    }

    await conn.commit();
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    await conn.end();
  }

  console.log("✓ Seeded Acme Growth Labs (Pro plan)");
  console.log("  Sign in: maya@acmegrowth.io / Flowmind2026!");
}

main().catch((error) => {
  console.error("✗ Seed failed");
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
