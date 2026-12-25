import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { mapWorkflow } from "@/lib/data";
import { isDbConfigured } from "@/lib/db/config";
import { requirePool } from "@/lib/db/pool";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import type { Workflow, WorkflowNode } from "@/lib/types";
import { runTriggeredWorkflow } from "@/lib/workflow-runs";

/**
 * Public trigger URL for a workflow: `/api/hooks/<workflow id>?token=<secret>`.
 *
 * Used by the Webhook, Form submit and Email received triggers. The secret lives
 * in the trigger node's settings, so regenerating it there revokes old URLs.
 * The response never includes run logs: form URLs are visible to site visitors.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 64 * 1024;
const HOOK_SUBTYPES = ["webhook", "form_submit", "email_received"];
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Webhook-Secret",
  "Cache-Control": "no-store",
};

function reply(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: CORS });
}

function sameSecret(expected: string, given: string) {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

function findTrigger(workflow: Workflow, token: string): WorkflowNode | undefined {
  return workflow.definition.nodes.find((node) => {
    const secret = String(node.data.config?.secret ?? "");
    return (
      node.data.kind === "trigger" &&
      HOOK_SUBTYPES.includes(node.data.subtype) &&
      secret.length >= 16 &&
      sameSecret(secret, token)
    );
  });
}

/** JSON objects, HTML form posts or plain text, capped at 64 KB. */
async function readPayload(request: Request): Promise<Record<string, unknown> | null> {
  const type = request.headers.get("content-type") ?? "";
  const length = Number(request.headers.get("content-length") ?? NaN);
  if (length > MAX_BYTES) return null;

  if (type.includes("multipart/form-data")) {
    if (Number.isNaN(length)) return null;
    const form = await request.formData();
    return Object.fromEntries(Array.from(form.entries()).filter(([, value]) => typeof value === "string"));
  }

  const text = await request.text();
  if (Buffer.byteLength(text) > MAX_BYTES) return null;
  if (!text) return {};
  if (type.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) return { items: parsed };
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : { value: parsed };
  } catch {
    return { raw: text };
  }
}

async function handle(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  if (rateLimited(`hook-ip:${callerIp(request)}`, 120, 60)) return reply({ error: "rate_limited" }, 429);
  if (!isDbConfigured()) return reply({ error: "unavailable" }, 503);

  const [rows] = await requirePool().query<RowDataPacket[]>(
    `SELECT id, workspace_id, name, description, status, definition, run_count, success_rate, credits_used, updated_at
       FROM workflows WHERE id = ? LIMIT 1`,
    [params.id.slice(0, 64)],
  );
  const row = rows[0];
  const workflow = row
    ? mapWorkflow({
        ...row,
        definition: typeof row.definition === "string" ? JSON.parse(row.definition) : row.definition,
      })
    : null;

  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? request.headers.get("x-webhook-secret") ?? "";
  const trigger = workflow ? findTrigger(workflow, token) : undefined;
  // Same answer for a missing workflow and a wrong secret.
  if (!row || !workflow || !trigger) return reply({ error: "not_found" }, 404);

  const method = trigger.data.subtype === "webhook" ? String(trigger.data.config.method ?? "POST") : "POST";
  if (request.method !== method) return reply({ error: "method_not_allowed", expected: method }, 405);
  if (workflow.status !== "active") {
    return reply({ error: "workflow_not_active", message: "Set the workflow to Active to accept requests." }, 409);
  }
  if (rateLimited(`hook:${workflow.id}`, 60, 60)) return reply({ error: "rate_limited" }, 429);

  let input: Record<string, unknown> | null;
  if (request.method === "GET") {
    url.searchParams.delete("token");
    input = Object.fromEntries(url.searchParams);
  } else {
    input = await readPayload(request).catch(() => null);
  }
  if (!input) return reply({ error: "invalid_payload", message: "Send at most 64 KB of JSON or form data." }, 413);

  const outcome = await runTriggeredWorkflow({
    workspaceId: String(row.workspace_id),
    workflow,
    trigger: trigger.data.subtype,
    input,
  });
  if (!outcome.ran) return reply({ error: outcome.reason }, 402);

  // A plain HTML <form> lands here in the browser: show a page, not JSON.
  if (request.headers.get("accept")?.includes("text/html")) {
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>Received</title><body style="font-family:system-ui;padding:3rem;text-align:center"><h1>Thank you</h1><p>Your message was received.</p></body>',
      { headers: { ...CORS, "Content-Type": "text/html; charset=utf-8" } },
    );
  }
  return reply({ received: true, runId: outcome.runId, status: outcome.status });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH };
