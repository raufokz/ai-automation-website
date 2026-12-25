import "server-only";

import { randomUUID } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { complete } from "./ai-providers";
import { createDbClient } from "./db/client";
import { ensureSchema } from "./db/migrate";
import { requirePool } from "./db/pool";
import { safeFetch } from "./net-guard";
import { CREDIT_COSTS } from "./plans";
import { NO_SENDER_HINT, workspaceSender } from "./system-mail";
import type { RunLogEntry, WorkflowDefinition, WorkflowEdge, WorkflowNode } from "./types";

/**
 * Workflow execution engine.
 *
 * A run walks the graph from trigger nodes and executes each step once. Live
 * triggers (webhook, form, schedule) pass their payload in as `input`.
 * In demo mode every external call is simulated and clearly labelled; in
 * connected mode supported nodes make real provider calls and fail honestly
 * when a credential, recipient or payload is missing. Nothing is silently
 * reported as successful.
 */

export interface RunResult {
  status: "success" | "failed";
  logs: RunLogEntry[];
  creditsUsed: number;
  aiNodesRun: number;
  durationMs: number;
  error?: string;
}

type RunContext = Record<string, unknown>;
type Branch = "true" | "false";

interface RunOptions {
  demo: boolean;
  /** Where CRM steps write. Omitted in demo mode. */
  workspaceId?: string;
  /** "manual", or the subtype of the live trigger that started the run. */
  trigger: string;
  /** Payload received by a webhook or form trigger. */
  input?: Record<string, unknown>;
  /** Needed to park the rest of a run behind a delay. */
  workflowId?: string;
  /** Continue a run that was waiting at a delay. */
  resume?: ResumeState;
  /** How many AI steps the workspace can still pay for. */
  aiBudget?: number;
}

export interface ResumeState {
  context: RunContext;
  queue: string[];
  visited: string[];
}

/** Waits this short are slept through; longer ones are resumed by the scheduler. */
const INLINE_WAIT_SECONDS = 20;
const MAX_STEPS = 300;
const UNIT_SECONDS: Record<string, number> = { seconds: 1, minutes: 60, hours: 3_600, days: 86_400 };

interface StepResult {
  log: RunLogEntry;
  branch?: Branch;
  /** Delay steps: park the steps that follow for this long. */
  waitSeconds?: number;
  /** Loop steps: run the steps that follow once per item. */
  items?: unknown[];
}

function logEntry(
  node: WorkflowNode,
  status: RunLogEntry["status"],
  message: string,
  credits = 0,
  durationMs = 0,
): RunLogEntry {
  return {
    id: `log_${node.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    nodeId: node.id,
    label: String(node.data.label),
    status,
    message,
    durationMs,
    credits,
    timestamp: new Date().toISOString(),
  };
}

/** Resolve `{{path.to.value}}` merge tags against the run context. */
function resolve(value: unknown, context: RunContext): string {
  const text = String(value ?? "");
  return text.replace(/\{\{\s*([\w.[\]]+)\s*\}\}/g, (_, path: string) => {
    const found = readPath(context, path);
    return found === undefined || found === null ? "" : String(found);
  });
}

function readPath(source: unknown, path: string): unknown {
  return path.split(".").reduce<unknown>((current, key) => {
    if (current === null || current === undefined || typeof current !== "object") return undefined;
    return (current as Record<string, unknown>)[key];
  }, source);
}

const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

/** Write a value at a dotted path such as "ai.result". */
function writePath(target: RunContext, path: string, value: unknown) {
  const keys = path.split(".").filter(Boolean);
  if (keys.some((key) => ["__proto__", "constructor", "prototype"].includes(key))) return;
  let current: Record<string, unknown> = target;
  keys.slice(0, -1).forEach((key) => {
    if (!current[key] || typeof current[key] !== "object") current[key] = {};
    current = current[key] as Record<string, unknown>;
  });
  const last = keys[keys.length - 1];
  if (last) current[last] = value;
}

/**
 * Expose a payload as `{{trigger.body.x}}`, `{{x}}` and, for flat form posts,
 * `{{contact.email}}`.
 */
function initialContext(input: Record<string, unknown> | undefined): RunContext {
  if (!input) return {};
  const { ai: _ignored, trigger: _reserved, ...fields } = input;
  const context: RunContext = { ...fields, trigger: { body: input } };
  if (!context.contact && typeof input.email === "string") {
    context.contact = {
      email: input.email,
      name: input.name ?? input.full_name ?? "",
      company: input.company ?? "",
      phone: input.phone ?? "",
    };
  }
  return context;
}

async function upsertContact(workspaceId: string, email: string, stage: string, context: RunContext) {
  const db = createDbClient();
  if (!db) throw new Error("The database is not configured, so the contact was not saved.");

  const { data: existing, error: lookupError } = await db
    .from("contacts")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("email", email)
    .limit(1);
  if (lookupError) throw new Error(`Could not check the CRM: ${lookupError.message}`);
  if (existing?.length) return `${email} is already in the CRM, so it was left unchanged.`;

  const field = (key: string, max: number) => String(readPath(context, `contact.${key}`) ?? "").trim().slice(0, max);
  const pipelineStage = ["new", "contacted", "qualified", "won", "lost"].includes(stage) ? stage : "new";
  const { error } = await db.from("contacts").insert({
    workspace_id: workspaceId,
    name: field("name", 120) || email.split("@")[0],
    email,
    company: field("company", 120),
    phone: field("phone", 40),
    stage: pipelineStage,
    tags: [],
    notes: String(context.message ?? "").slice(0, 2000),
    value: 0,
    source: "Workflow",
    last_contacted_at: new Date().toISOString(),
  });
  if (error) throw new Error(`Could not save the contact: ${error.message}`);
  return `Added ${email} to the CRM in stage ${pipelineStage}.`;
}

function evaluateCondition(node: WorkflowNode, context: RunContext): { branch: Branch; message: string } {
  const field = String(node.data.config.field ?? "");
  const operator = String(node.data.config.operator ?? "=");
  const expectedRaw = node.data.config.value;
  const actual = readPath(context, field);

  if (actual === undefined || actual === null) {
    return { branch: "false", message: `Field "${field}" was not present, so the condition took the No branch.` };
  }

  const expected = typeof actual === "number" ? Number(expectedRaw) : String(expectedRaw);
  let result = false;
  switch (operator) {
    case "=":
      result = String(actual) === String(expected);
      break;
    case "!=":
      result = String(actual) !== String(expected);
      break;
    case ">":
      result = Number(actual) > Number(expected);
      break;
    case ">=":
      result = Number(actual) >= Number(expected);
      break;
    case "<":
      result = Number(actual) < Number(expected);
      break;
    case "<=":
      result = Number(actual) <= Number(expected);
      break;
    case "contains":
      result = String(actual).toLowerCase().includes(String(expected).toLowerCase());
      break;
    default:
      result = false;
  }

  return {
    branch: result ? "true" : "false",
    message: `Checked ${field} ${operator} ${String(expectedRaw)} → ${result ? "Yes" : "No"}.`,
  };
}

function demoAiOutput(prompt: string) {
  const lower = prompt.toLowerCase();
  if (lower.includes("priority") || lower.includes("urgent")) {
    return { priority: "high", category: "billing", summary: "Demo classification: urgent billing question." };
  }
  if (lower.includes("score") || lower.includes("lead")) {
    return { score: 82, tier: "hot", summary: "Demo analysis: strong ICP fit, budget confirmed, ready for sales." };
  }
  return { summary: "Demo output: the model analysed the upstream data and returned a concise result." };
}

async function callModel(node: WorkflowNode, context: RunContext) {
  const prompt = resolve(node.data.config.prompt ?? "", context);
  const result = await complete({
    model: String(node.data.config.model ?? ""),
    temperature: Number(node.data.config.temperature ?? 0.3),
    maxTokens: 900,
    messages: [
      { role: "system", content: "You are a workflow step. Return concise, useful output for the next step." },
      { role: "user", content: `${prompt}\n\nUpstream data:\n${JSON.stringify(context, null, 2).slice(0, 12_000)}` },
    ],
  });
  if (!result.text) throw new Error("The model returned an empty response.");
  return result.text;
}

/** The list a loop walks over: an array, or a JSON/comma separated string. */
function loopItems(context: RunContext, path: string): unknown[] {
  const found =
    readPath(context, path) ?? (path.startsWith("trigger.") ? readPath(context, path.replace("trigger.", "trigger.body.")) : undefined);
  if (Array.isArray(found)) return found;
  if (typeof found === "string" && found.trim()) {
    try {
      const parsed = JSON.parse(found);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Not JSON: treat it as a list of values.
    }
    return found.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
  }
  throw new Error(`Loop found no list at "${path}". Send an array with the trigger, for example {"items": [1, 2]}.`);
}

async function createTask(workspaceId: string, title: string, description: string) {
  await ensureSchema();
  const pool = requirePool();
  const [projects] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM projects WHERE workspace_id = ? AND name = 'Automation' LIMIT 1",
    [workspaceId],
  );
  let projectId = projects[0]?.id as string | undefined;
  if (!projectId) {
    projectId = randomUUID();
    await pool.query("INSERT INTO projects (id, workspace_id, name, description) VALUES (?, ?, 'Automation', ?)", [
      projectId,
      workspaceId,
      "Tasks created by workflows",
    ]);
  }
  await pool.query("INSERT INTO tasks (id, workspace_id, project_id, title, description) VALUES (?, ?, ?, ?, ?)", [
    randomUUID(),
    workspaceId,
    projectId,
    title.slice(0, 255),
    description.slice(0, 4_000),
  ]);
}

async function postJson(url: string, body: unknown) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await safeFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const text = await response.text().catch(() => "");
    if (!response.ok) throw new Error(`The service returned ${response.status}. ${text.slice(0, 160)}`);
    return text;
  } finally {
    clearTimeout(timer);
  }
}

function parseAi(text: string) {
  const match = text.match(/\{[\s\S]*\}/);
  if (match) {
    try {
      return JSON.parse(match[0]);
    } catch {
      // Fall through to plain text.
    }
  }
  return { output: text };
}

async function executeNode(node: WorkflowNode, context: RunContext, options: RunOptions): Promise<StepResult> {
  const { demo } = options;
  const started = Date.now();
  const kind = node.data.kind;
  const subtype = String(node.data.subtype);
  const config = node.data.config ?? {};

  try {
    if (kind === "trigger") {
      const detail = options.input
        ? `Received ${Object.keys(options.input).length} field(s) from the ${String(node.data.label)} trigger.`
        : options.trigger === "schedule"
          ? `Started by schedule ${String(config.cron ?? "")}.`
          : subtype === "schedule"
          ? `Manual run of schedule ${String(config.cron ?? "cron")}.`
          : subtype === "webhook"
            ? "Manual test run. Live requests arrive at the trigger URL."
            : `Trigger "${String(node.data.label)}" ready for a manual run.`;
      return { log: logEntry(node, "success", detail, 0, Date.now() - started) };
    }

    if (kind === "condition") {
      const result = evaluateCondition(node, context);
      return { log: logEntry(node, "success", result.message, 0, Date.now() - started), branch: result.branch };
    }

    if (kind === "delay") {
      const amount = Math.max(0, Number(config.amount ?? 1) || 0);
      const unit = String(config.unit ?? "hours");
      const seconds = Math.min(amount * (UNIT_SECONDS[unit] ?? 3_600), 90 * 86_400);
      if (demo) {
        return {
          log: logEntry(node, "success", `Demo run: simulated a ${amount} ${unit} delay and continued immediately.`, 0, Date.now() - started),
        };
      }
      if (seconds <= INLINE_WAIT_SECONDS) {
        await new Promise((resolveWait) => setTimeout(resolveWait, seconds * 1000));
        return { log: logEntry(node, "success", `Waited ${amount} ${unit}.`, 0, Date.now() - started) };
      }
      if (!options.workspaceId || !options.workflowId) throw new Error("Save the workflow before running a delay step.");
      const at = new Date(Date.now() + seconds * 1000);
      return {
        log: logEntry(node, "success", `Waiting ${amount} ${unit}. The next steps run after ${at.toISOString()}.`, 0, Date.now() - started),
        waitSeconds: seconds,
      };
    }

    if (kind === "loop") {
      if (demo) {
        return {
          log: logEntry(node, "success", "Demo run: simulated iterating over 3 sample items.", 0, Date.now() - started),
        };
      }
      const path = String(config.items ?? "trigger.items");
      const limit = Math.min(Math.max(Number(config.maxIterations ?? 50) || 50, 1), 100);
      const items = loopItems(context, path).slice(0, limit);
      return {
        log: logEntry(node, "success", `Looping over ${items.length} item(s). Use {{item}} in the steps that follow.`, 0, Date.now() - started),
        items,
      };
    }

    if (kind === "ai") {
      if (demo) {
        const output = demoAiOutput(String(config.prompt ?? ""));
        context.ai = { ...(typeof context.ai === "object" ? context.ai : {}), ...output };
        return {
          log: logEntry(
            node,
            "success",
            `Demo AI output: ${JSON.stringify(output).slice(0, 220)}`,
            CREDIT_COSTS.ai_node_run,
            Date.now() - started + 900,
          ),
        };
      }

      const text = await callModel(node, context);
      context.ai = parseAi(text);
      writePath(context, String(config.outputVariable || "ai.result"), text);
      return {
        log: logEntry(node, "success", `AI returned: ${text.slice(0, 240)}`, CREDIT_COSTS.ai_node_run, Date.now() - started),
      };
    }

    if (kind === "action") {
      if (subtype === "http_request") {
        const url = resolve(config.url ?? "", context);
        const method = String(config.method ?? "POST");
        if (!/^https?:\/\//i.test(url)) throw new Error(`HTTP request URL is not valid: "${url}"`);
        if (demo) {
          return {
            log: logEntry(node, "success", `Demo run: simulated ${method} ${url} — no external request was sent.`, 0, Date.now() - started + 300),
          };
        }

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 15_000);
        try {
          const body = method === "GET" ? undefined : resolve(config.body ?? "{}", context);
          const response = await safeFetch(url, {
            method,
            headers: body ? { "Content-Type": "application/json" } : undefined,
            body,
            signal: controller.signal,
          });
          const text = await response.text().catch(() => "");
          if (!response.ok) {
            throw new Error(`${method} ${url} returned ${response.status}. ${text.slice(0, 160)}`);
          }
          return {
            log: logEntry(node, "success", `${method} ${url} responded ${response.status}.`, 0, Date.now() - started),
          };
        } finally {
          clearTimeout(timer);
        }
      }

      if (subtype === "send_email") {
        const to = resolve(config.to || "{{contact.email}}", context);
        const subject = resolve(config.template || node.data.label, context);
        const message = resolve(config.message || subject, context);
        if (demo) {
          return {
            log: logEntry(
              node,
              "success",
              `Demo run: simulated sending "${subject}"${to ? ` to ${to}` : ""}. No email was sent.`,
              0,
              Date.now() - started + 200,
            ),
          };
        }

        if (!to || !EMAIL_RE.test(to)) {
          throw new Error(`No valid recipient email in context (resolved "${to || "empty"}"). Pass contact.email from a trigger.`);
        }
        const sender = options.workspaceId ? await workspaceSender(options.workspaceId) : null;
        if (!sender) throw new Error(`${NO_SENDER_HINT} The email was not sent.`);
        const sent = await sender.send({
          to,
          subject,
          text: message,
          html: `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>`,
        });
        if (!sent.ok) throw new Error(`The email was not sent: ${sent.error}`);
        return { log: logEntry(node, "success", `Email sent from ${sender.from} to ${to}.`, 0, Date.now() - started) };
      }

      if (subtype === "google_sheet") {
        if (demo) {
          return {
            log: logEntry(node, "success", `Demo run: simulated writing to sheet "${String(config.spreadsheet ?? "")}".`, 0, Date.now() - started + 250),
          };
        }
        const url = String(config.scriptUrl || process.env.GOOGLE_SHEETS_WEBHOOK_URL || "").trim();
        if (!/^https:\/\/script\.google\.com\//.test(url)) {
          throw new Error("Paste your Google Apps Script web app URL into this step (the step's settings show the script to use).");
        }
        const trigger = context.trigger as { body?: Record<string, unknown> } | undefined;
        const row = (context.contact ?? trigger?.body ?? context) as Record<string, unknown>;
        await postJson(url, {
          spreadsheet: String(config.spreadsheet ?? ""),
          sheet: String(config.sheet ?? ""),
          operation: String(config.operation ?? "append"),
          row,
        });
        return { log: logEntry(node, "success", `Row sent to the Google Sheet "${String(config.sheet ?? "")}".`, 0, Date.now() - started) };
      }

      if (subtype === "slack_message") {
        const message = resolve(config.message ?? "", context) || String(node.data.label);
        if (demo) {
          return { log: logEntry(node, "success", "Demo run: simulated a Slack message.", 0, Date.now() - started + 120) };
        }
        const url = String(config.webhookUrl || process.env.SLACK_WEBHOOK_URL || "").trim();
        if (!/^https:\/\/hooks\.slack\.com\//.test(url)) {
          throw new Error("Paste a Slack incoming webhook URL (https://hooks.slack.com/...) into this step.");
        }
        await postJson(url, { text: message });
        return { log: logEntry(node, "success", "Posted the message to Slack.", 0, Date.now() - started) };
      }

      if (subtype === "create_task") {
        const title = resolve(config.title ?? "", context).trim() || String(node.data.label);
        const description = resolve(config.description ?? "", context);
        if (demo) {
          return { log: logEntry(node, "success", `Demo run: simulated creating the task "${title}".`, 0, Date.now() - started + 100) };
        }
        if (!options.workspaceId) throw new Error("No workspace for this run, so the task was not created.");
        await createTask(options.workspaceId, title, description);
        return { log: logEntry(node, "success", `Created the task "${title}" in the Automation project.`, 0, Date.now() - started) };
      }

      if (subtype === "crm_contact") {
        const email = resolve(config.email || "{{contact.email}}", context).trim().toLowerCase();
        if (demo) {
          return {
            log: logEntry(
              node,
              "success",
              `Demo run: simulated creating a CRM contact${email ? ` for ${email}` : ""} in stage ${String(config.pipeline ?? "New")}.`,
              0,
              Date.now() - started + 150,
            ),
          };
        }

        if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
          throw new Error(`CRM contact needs a valid email. Resolved "${email || "empty"}" — pass contact.email from a trigger.`);
        }
        if (!options.workspaceId) throw new Error("No workspace for this run, so the contact was not saved.");
        const saved = await upsertContact(
          options.workspaceId,
          email,
          String(config.pipeline ?? "New").toLowerCase(),
          context,
        );
        return { log: logEntry(node, "success", saved, 0, Date.now() - started) };
      }

      throw new Error(`The "${subtype}" action cannot be executed yet.`);
    }

    throw new Error(`Unsupported node kind "${String(kind)}".`);
  } catch (error) {
    return {
      log: logEntry(
        node,
        "failed",
        error instanceof Error ? error.message : "This step failed for an unknown reason.",
        0,
        Date.now() - started,
      ),
    };
  }
}

export async function runWorkflow(
  definition: WorkflowDefinition,
  { demo, workspaceId, workflowId, trigger = "manual", input, resume, aiBudget = Infinity }: Omit<RunOptions, "trigger"> & { trigger?: string },
): Promise<RunResult> {
  const startedAt = Date.now();
  const nodes = definition.nodes ?? [];
  const edges: WorkflowEdge[] = definition.edges ?? [];
  const logs: RunLogEntry[] = [];
  const context = resume?.context ?? initialContext(input);

  if (nodes.length === 0) {
    return {
      status: "failed",
      logs: [],
      creditsUsed: 0,
      aiNodesRun: 0,
      durationMs: 0,
      error: "Add at least one trigger node before running this workflow.",
    };
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const known = (ids: string[]) => ids.map((id) => nodeById.get(id)).filter((node): node is WorkflowNode => Boolean(node));
  const incoming = new Set(edges.map((edge) => edge.target));
  const start: WorkflowNode[] = resume
    ? known(resume.queue)
    : nodes.filter((node) => node.data.kind === "trigger" || !incoming.has(node.id));
  if (!resume && start.length === 0) start.push(nodes[0]);

  const visited = new Set<string>(resume?.visited ?? []);
  const reached = new Set<string>(visited);
  const parked: { seconds: number; queue: string[] }[] = [];
  let aiNodesRun = 0;
  let creditsUsed = 0;
  let failed = false;
  let error: string | undefined;
  let steps = 0;

  const fail = (node: WorkflowNode, message: string) => {
    logs.push(logEntry(node, "failed", message));
    failed = true;
    error = message;
  };

  async function drain(queue: WorkflowNode[], seen: Set<string>, insideLoop: boolean) {
    while (queue.length > 0 && !failed) {
      const node = queue.shift()!;
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      reached.add(node.id);

      steps += 1;
      if (steps > MAX_STEPS) return fail(node, `Stopped after ${MAX_STEPS} steps. Shorten the loop.`);
      if (node.data.kind === "ai" && !demo && aiNodesRun >= aiBudget) {
        return fail(node, "Not enough credits for another AI step.");
      }

      const result = await executeNode(node, context, { demo, workspaceId, workflowId, trigger, input });
      logs.push(result.log);
      if (result.log.status === "failed") {
        failed = true;
        error = result.log.message;
        return;
      }
      if (node.data.kind === "ai") {
        aiNodesRun += 1;
        creditsUsed += CREDIT_COSTS.ai_node_run;
      }

      let outgoing = edges.filter((edge) => edge.source === node.id);
      if (node.data.kind === "condition" && result.branch) {
        const matching = outgoing.filter((edge) => edge.sourceHandle === result.branch);
        // Condition nodes created before handles were configured fall back to all
        // outgoing edges so the run can still continue.
        if (matching.length > 0) outgoing = matching;
      }
      const next = known(outgoing.map((edge) => edge.target)).filter((item) => !seen.has(item.id));

      if (result.waitSeconds) {
        if (insideLoop) return fail(node, `Inside a loop, delays can be ${INLINE_WAIT_SECONDS} seconds at most.`);
        if (next.length) parked.push({ seconds: result.waitSeconds, queue: next.map((item) => item.id) });
        continue;
      }

      if (result.items) {
        for (let index = 0; index < result.items.length && !failed; index += 1) {
          context.item = result.items[index];
          context.index = index;
          await drain([...next], new Set(seen), true);
        }
        // Those steps have had their turn; do not run them again after the loop.
        reached.forEach((id) => seen.add(id));
        continue;
      }

      queue.push(...next);
    }
  }

  await drain(start, visited, false);

  if (!failed && !demo && parked.length && workspaceId && workflowId) {
    await ensureSchema();
    for (const wait of parked) {
      const state: ResumeState = { context, queue: wait.queue, visited: Array.from(visited) };
      const resumeAt = new Date(Date.now() + wait.seconds * 1000).toISOString().slice(0, 19).replace("T", " ");
      await requirePool().query(
        "INSERT INTO workflow_jobs (id, workspace_id, workflow_id, resume_at, state) VALUES (?, ?, ?, ?, ?)",
        [randomUUID(), workspaceId, workflowId, resumeAt, JSON.stringify(state)],
      );
    }
  }

  if (failed) {
    for (const node of nodes) {
      if (reached.has(node.id)) continue;
      logs.push(logEntry(node, "skipped", "Skipped because an earlier step failed."));
    }
  }

  return {
    status: failed ? "failed" : "success",
    logs,
    creditsUsed,
    aiNodesRun,
    durationMs: Math.max(1, Date.now() - startedAt),
    error,
  };
}
