import "server-only";

import { createDbClient } from "./db/client";
import { safeFetch } from "./net-guard";
import { CREDIT_COSTS } from "./plans";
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
}

interface StepResult {
  log: RunLogEntry;
  branch?: Branch;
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

async function callOpenAI(node: WorkflowNode, context: RunContext) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OPENAI_API_KEY is not configured. Add it to .env.local to run AI nodes.");
  }

  const prompt = resolve(node.data.config.prompt ?? "", context);
  const model = String(node.data.config.model ?? "gpt-4o-mini");
  const temperature = Number(node.data.config.temperature ?? 0.3);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        temperature,
        messages: [
          { role: "system", content: "You are a workflow step. Return concise, useful output for the next step." },
          { role: "user", content: `${prompt}\n\nUpstream data:\n${JSON.stringify(context, null, 2)}` },
        ],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(`OpenAI returned ${response.status}. ${detail.slice(0, 180)}`);
    }

    const json: any = await response.json();
    const text = json?.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("OpenAI returned an empty response.");
    return text as string;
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
      const amount = String(config.amount ?? "1");
      const unit = String(config.unit ?? "hours");
      const message = demo
        ? `Demo run: simulated a ${amount} ${unit} delay and continued immediately.`
        : `Noted a ${amount} ${unit} delay. Waiting is not supported yet, so the run continued immediately.`;
      return { log: logEntry(node, "success", message, 0, Date.now() - started) };
    }

    if (kind === "loop") {
      if (demo) {
        return {
          log: logEntry(node, "success", "Demo run: simulated iterating over 3 sample items.", 0, Date.now() - started),
        };
      }
      throw new Error("Loop steps cannot be executed yet. Remove this node to run the workflow.");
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

      const text = await callOpenAI(node, context);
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
        // The catalog placeholder is not a verified sender.
        const ownSender = config.from && config.from !== "hello@company.com" ? config.from : undefined;
        const from = resolve(ownSender ?? process.env.BREVO_SENDER_EMAIL ?? "", context);
        const subject = resolve(config.template || node.data.label, context);
        const message = resolve(config.message || subject, context);
        if (demo) {
          return {
            log: logEntry(
              node,
              "success",
              `Demo run: simulated sending "${subject}"${to ? ` to ${to || "the contact"}` : ""}. No email was sent.`,
              0,
              Date.now() - started + 200,
            ),
          };
        }

        if (!process.env.BREVO_API_KEY) throw new Error("BREVO_API_KEY is not configured, so the email was not sent.");
        if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
          throw new Error(`No valid recipient email in context (resolved "${to || "empty"}"). Pass contact.email from a trigger.`);
        }
        if (!from || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(from)) {
          throw new Error(`No valid sender email. Set BREVO_SENDER_EMAIL or the node's From field (resolved "${from || "empty"}").`);
        }

        const response = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: { "Content-Type": "application/json", "api-key": process.env.BREVO_API_KEY },
          body: JSON.stringify({
            sender: { email: from, name: "AI Automation" },
            to: [{ email: to }],
            subject,
            htmlContent: `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>`,
          }),
        });
        if (!response.ok) {
          const detail = await response.text().catch(() => "");
          throw new Error(`Brevo returned ${response.status}. ${detail.slice(0, 160)}`);
        }
        return { log: logEntry(node, "success", `Email queued via Brevo for ${to}.`, 0, Date.now() - started) };
      }

      if (subtype === "google_sheet") {
        if (demo) {
          return {
            log: logEntry(node, "success", `Demo run: simulated writing to sheet "${String(config.spreadsheet ?? "")}".`, 0, Date.now() - started + 250),
          };
        }
        throw new Error("Google Sheets needs a stored OAuth token. Connect Google Sheets in Integrations, then rerun.");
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
  { demo, workspaceId, trigger = "manual", input }: Omit<RunOptions, "trigger"> & { trigger?: string },
): Promise<RunResult> {
  const startedAt = Date.now();
  const nodes = definition.nodes ?? [];
  const edges: WorkflowEdge[] = definition.edges ?? [];
  const logs: RunLogEntry[] = [];
  const context = initialContext(input);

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
  const incoming = new Set(edges.map((edge) => edge.target));
  const queue: WorkflowNode[] = nodes.filter((node) => node.data.kind === "trigger" || !incoming.has(node.id));
  if (queue.length === 0) queue.push(nodes[0]);

  const visited = new Set<string>();
  let aiNodesRun = 0;
  let creditsUsed = 0;
  let failed = false;
  let error: string | undefined;
  let steps = 0;

  while (queue.length > 0 && !failed && steps < 100) {
    steps += 1;
    const node = queue.shift()!;
    if (visited.has(node.id)) continue;
    visited.add(node.id);

    const result = await executeNode(node, context, { demo, workspaceId, trigger, input });
    logs.push(result.log);

    if (result.log.status === "failed") {
      failed = true;
      error = result.log.message;
      break;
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

    outgoing.forEach((edge) => {
      const next = nodeById.get(edge.target);
      if (next && !visited.has(next.id)) queue.push(next);
    });
  }

  if (failed) {
    for (const node of nodes) {
      if (visited.has(node.id)) continue;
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
