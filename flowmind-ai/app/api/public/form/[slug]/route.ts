import { randomUUID } from "node:crypto";
import { after, NextResponse } from "next/server";
import type { RowDataPacket } from "mysql2";
import { fail } from "@/lib/api/guard";
import { mapWorkflow } from "@/lib/data";
import { isDbConfigured } from "@/lib/db/config";
import { ensureSchema } from "@/lib/db/migrate";
import { requirePool } from "@/lib/db/pool";
import { readAnswers } from "@/lib/forms";
import { mapForm } from "@/lib/forms-db";
import { ownerEmails } from "@/lib/notify";
import { callerIp, rateLimited } from "@/lib/rate-limit";
import { workspaceSender } from "@/lib/system-mail";
import { runTriggeredWorkflow } from "@/lib/workflow-runs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Props = { params: Promise<{ slug: string }> };

async function findForm(slug: string) {
  if (!isDbConfigured()) return null;
  await ensureSchema();
  const [rows] = await requirePool().query<RowDataPacket[]>("SELECT * FROM forms WHERE slug = ? AND active = 1", [slug]);
  return rows[0] ? { ...mapForm(rows[0]), workspaceId: String(rows[0].workspace_id) } : null;
}

export async function GET(_request: Request, props: Props) {
  const form = await findForm((await props.params).slug);
  if (!form) return fail("This form is not available.", 404, "not_found");
  const { title, description, fields, thanks } = form;
  return NextResponse.json({ form: { title, description, fields, thanks } });
}

export async function POST(request: Request, props: Props) {
  const { slug } = await props.params;
  if (rateLimited(`form:${callerIp(request)}`, 8, 600) || rateLimited(`form-page:${slug}`, 200, 3600)) {
    return fail("Too many submissions. Please try again later.", 429, "rate_limited");
  }
  const form = await findForm(slug);
  if (!form) return fail("This form is not available.", 404, "not_found");
  const body = (await request.json().catch(() => null)) as { values?: Record<string, unknown>; website?: string } | null;
  if (!body?.values || typeof body.values !== "object") return fail("Fill in the form.");
  // Hidden field that only bots fill in.
  if (body.website) return NextResponse.json({ ok: true });
  const read = readAnswers(form.fields, body.values);
  if (!read.ok) return fail(read.message);

  const pool = requirePool();
  const [count] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS n FROM form_responses WHERE form_id = ?", [form.id]);
  if (Number(count[0].n) >= 5_000) return fail("This form is not taking more responses.", 409, "full");
  await pool.query("INSERT INTO form_responses (id, workspace_id, form_id, data) VALUES (?, ?, ?, ?)", [
    randomUUID(),
    form.workspaceId,
    form.id,
    JSON.stringify(read.values),
  ]);

  const answers = Object.fromEntries(form.fields.map((field) => [field.label, read.values[field.id]]));
  const email = form.fields.filter((field) => field.type === "email").map((field) => read.values[field.id])[0]?.toLowerCase();
  const nameField = form.fields.find((field) => field.type === "text" && /name/i.test(field.label));
  const name = (nameField && read.values[nameField.id]) || email?.split("@")[0] || "";

  if (form.addToCrm && email) {
    const [existing] = await pool.query<RowDataPacket[]>("SELECT id FROM contacts WHERE workspace_id = ? AND email = ? LIMIT 1", [
      form.workspaceId,
      email,
    ]);
    if (!existing.length) {
      await pool.query(
        `INSERT INTO contacts (id, workspace_id, name, email, tags, notes, source, last_contacted_at)
         VALUES (?, ?, ?, ?, '["form"]', ?, ?, UTC_TIMESTAMP())`,
        [randomUUID(), form.workspaceId, name.slice(0, 160), email, "", `Form: ${form.title}`.slice(0, 120)],
      );
    }
  }
  await pool.query(
    "INSERT INTO activities (id, workspace_id, type, title, description, metadata) VALUES (?, ?, 'crm', ?, ?, '{}')",
    [randomUUID(), form.workspaceId, `Form response: ${form.title}`.slice(0, 200), name || "New response"],
  );

  after(async () => {
    try {
      if (form.notify && !rateLimited(`form-mail:${form.id}`, 30, 3600)) {
        const sender = await workspaceSender(form.workspaceId);
        const text = Object.entries(answers).map(([label, value]) => `${label}: ${value}`).join("\n");
        for (const to of sender ? await ownerEmails(form.workspaceId) : []) {
          await sender!.send({ to, subject: `New response: ${form.title}`, text });
        }
      }
      if (form.workflowId) {
        const [rows] = await pool.query<RowDataPacket[]>(
          `SELECT id, name, description, status, definition, run_count, success_rate, credits_used, updated_at
             FROM workflows WHERE id = ? AND workspace_id = ? AND status = 'active'`,
          [form.workflowId, form.workspaceId],
        );
        if (rows[0]) {
          const definition = typeof rows[0].definition === "string" ? JSON.parse(rows[0].definition) : rows[0].definition;
          await runTriggeredWorkflow({
            workspaceId: form.workspaceId,
            workflow: mapWorkflow({ ...rows[0], definition }),
            trigger: "form_submit",
            input: { ...answers, email: email ?? "", name, form: form.title },
          });
        }
      }
    } catch (error) {
      console.error("[forms] follow-up failed:", error instanceof Error ? error.message : error);
    }
  });

  return NextResponse.json({ ok: true });
}
