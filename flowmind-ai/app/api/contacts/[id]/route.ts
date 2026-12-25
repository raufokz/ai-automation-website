import { NextResponse } from "next/server";
import { demoContacts } from "@/lib/demo-data";
import { contactPatchSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Contact } from "@/lib/types";

export const dynamic = "force-dynamic";

const CONTACT_COLUMNS =
  "id, name, email, company, phone, stage, tags, notes, score, value, source, last_contacted_at, follow_up_at, created_at";

function mapContact(row: any): Contact {
  return {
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
  };
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = contactPatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_contact", message: firstIssue(parsed.error) }, { status: 400 });
  }
  if (Object.keys(parsed.data).length === 0) {
    return NextResponse.json({ error: "empty_patch", message: "Nothing to update." }, { status: 400 });
  }

  if (ctx.demo) {
    const seed = demoContacts.find((contact) => contact.id === params.id);
    const { followUpAt, ...rest } = parsed.data;
    const updated: Contact = {
      ...(seed ?? {
        id: params.id,
        name: "New contact",
        email: "",
        company: "",
        phone: "",
        stage: "new",
        tags: [],
        notes: "",
        score: 0,
        value: 0,
        source: "Manual",
        lastContactedAt: new Date().toISOString(),
        followUpAt: null,
        createdAt: new Date().toISOString(),
      }),
      ...rest,
      followUpAt: followUpAt === undefined ? seed?.followUpAt ?? null : followUpAt,
    };
    return NextResponse.json({ contact: updated, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { followUpAt, ...rest } = parsed.data;
  const update: Record<string, unknown> = { ...rest };
  if (followUpAt !== undefined) update.follow_up_at = followUpAt;

  const { data, error } = await db
    .from("contacts")
    .update(update)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .select(CONTACT_COLUMNS)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "not_found", message: "Contact not found." }, { status: 404 });
  }

  return NextResponse.json({ contact: mapContact(data) });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can delete contacts." }, { status: 403 });
  }

  if (ctx.demo) return NextResponse.json({ ok: true, deleted: params.id, demo: true });

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { error } = await db
    .from("contacts")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deleted: params.id });
}
