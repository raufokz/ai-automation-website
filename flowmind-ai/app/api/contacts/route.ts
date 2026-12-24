import { NextResponse } from "next/server";
import { getContacts } from "@/lib/data";
import { contactWriteSchema, firstIssue } from "@/lib/schemas";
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

export async function GET() {
  const ctx = await getWorkspaceContext();
  const contacts = await getContacts(ctx);
  return NextResponse.json({ contacts, demo: ctx.demo });
}

export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = contactWriteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_contact", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const { name, email, company, phone, stage, tags, notes, value, source, followUpAt } = parsed.data;

  if (ctx.demo) {
    const contact: Contact = {
      id: `c_demo_${crypto.randomUUID()}`,
      name,
      email,
      company,
      phone,
      stage,
      tags,
      notes,
      score: 0,
      value,
      source,
      lastContactedAt: new Date().toISOString(),
      followUpAt: followUpAt ?? null,
      createdAt: new Date().toISOString(),
    };
    return NextResponse.json({ contact, demo: true }, { status: 201 });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data, error } = await db
    .from("contacts")
    .insert({
      workspace_id: ctx.workspace.id,
      name,
      email,
      company,
      phone,
      stage,
      tags,
      notes,
      value,
      source,
      follow_up_at: followUpAt ?? null,
      last_contacted_at: new Date().toISOString(),
      created_by: ctx.user.id,
    })
    .select(CONTACT_COLUMNS)
    .single();

  if (error) {
    return NextResponse.json({ error: "create_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ contact: mapContact(data) }, { status: 201 });
}
