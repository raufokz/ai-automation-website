import { NextResponse } from "next/server";
import { demoMembers } from "@/lib/demo-data";
import { firstIssue, memberPatchSchema } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

interface MemberRecord {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  status: "active" | "invited";
}

export async function PATCH(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  if (ctx.role === "member") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can change roles." }, { status: 403 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = memberPatchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_role", message: firstIssue(parsed.error) }, { status: 400 });
  }
  if (parsed.data.role === "owner" && ctx.role !== "owner") {
    return NextResponse.json({ error: "forbidden", message: "Only an owner can promote another owner." }, { status: 403 });
  }

  if (ctx.demo) {
    const seed = demoMembers.find((member) => member.id === params.id);
    const member: MemberRecord = {
      ...(seed ?? {
        id: params.id,
        name: "Teammate",
        email: "teammate@example.com",
        role: "member" as const,
        status: "active" as const,
      }),
      role: parsed.data.role,
    };
    return NextResponse.json({ member, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data: target } = await db
    .from("members")
    .select("role")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .maybeSingle();

  if (target?.role === "owner" && parsed.data.role !== "owner") {
    if (ctx.role !== "owner") {
      return NextResponse.json({ error: "forbidden", message: "Only an owner can change an owner." }, { status: 403 });
    }
    const { count } = await db
      .from("members")
      .select("*", { count: "exact", head: true })
      .eq("workspace_id", ctx.workspace.id)
      .eq("role", "owner");
    if ((count ?? 0) <= 1) {
      return NextResponse.json({ error: "last_owner", message: "A workspace needs at least one owner." }, { status: 403 });
    }
  }

  const { data, error } = await db
    .from("members")
    .update({ role: parsed.data.role })
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .select("id, full_name, email, role, status")
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: "update_failed", message: error.message }, { status: 500 });
  }
  if (!data) {
    return NextResponse.json({ error: "not_found", message: "Member not found." }, { status: 404 });
  }

  return NextResponse.json({
    member: {
      id: data.id,
      name: data.full_name ?? data.email,
      email: data.email,
      role: data.role,
      status: data.status === "invited" ? "invited" : "active",
    },
  });
}

export async function DELETE(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  if (ctx.role === "member") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can remove members." }, { status: 403 });
  }

  if (ctx.demo) {
    const seed = demoMembers.find((member) => member.id === params.id);
    if (seed?.role === "owner") {
      return NextResponse.json({ error: "owner", message: "The workspace owner cannot be removed." }, { status: 403 });
    }
    return NextResponse.json({ ok: true, deleted: params.id, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { data: target } = await db
    .from("members")
    .select("role, user_id")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id)
    .maybeSingle();

  if (!target) {
    return NextResponse.json({ error: "not_found", message: "Member not found." }, { status: 404 });
  }
  if (target.role === "owner") {
    return NextResponse.json({ error: "owner", message: "The workspace owner cannot be removed." }, { status: 403 });
  }

  const { error } = await db
    .from("members")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", params.id);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deleted: params.id });
}
