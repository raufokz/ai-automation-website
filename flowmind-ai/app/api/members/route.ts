import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { devLinksAllowed } from "@/lib/auth/dev-links";
import { createMagicLink } from "@/lib/auth/magic";
import { mailConfigured, sendInviteEmail } from "@/lib/auth/mail";
import { createDbAdminClient, createDbClient } from "@/lib/db/client";
import { APP_URL } from "@/lib/db/config";
import { demoMembers } from "@/lib/demo-data";
import { planFor } from "@/lib/plans";
import { firstIssue, memberInviteSchema } from "@/lib/schemas";
import { getWorkspaceContext } from "@/lib/workspace";

export const dynamic = "force-dynamic";

interface MemberRecord {
  id: string;
  name: string;
  email: string;
  role: "owner" | "admin" | "member";
  status: "active" | "invited";
}

export async function GET() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return NextResponse.json({ members: demoMembers, demo: true });

  const db = createDbClient();
  if (!db) return NextResponse.json({ members: [] });
  const { data } = await db
    .from("members")
    .select("id, full_name, email, role, status")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: true });

  return NextResponse.json({
    members: (data ?? []).map((row: any) => ({
      id: row.id,
      name: row.full_name ?? row.email,
      email: row.email,
      role: row.role,
      status: row.status === "invited" ? "invited" : "active",
    })),
  });
}

/**
 * Invite a teammate.
 *
 * Self-hosted auth has no "invite user" API, so we:
 *   1. Create a placeholder `users` row (password_hash NULL) when the email is
 *      new. The account is claimed automatically on their first sign-in.
 *   2. Add an `invited` membership to this workspace.
 *   3. Email a one-time magic link (Brevo) or return it for local testing.
 */
export async function POST(request: Request) {
  const ctx = await getWorkspaceContext();

  if (ctx.role === "member") {
    return NextResponse.json({ error: "forbidden", message: "Only owners and admins can invite members." }, { status: 403 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Request body must be JSON." }, { status: 400 });
  }

  const parsed = memberInviteSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_invite", message: firstIssue(parsed.error) }, { status: 400 });
  }

  const email = parsed.data.email.trim().toLowerCase();
  const role = parsed.data.role;
  const plan = planFor(ctx.workspace.planId);

  if (ctx.demo) {
    const member: MemberRecord = {
      id: `m_demo_${randomUUID()}`,
      name: email.split("@")[0],
      email,
      role,
      status: "invited",
    };
    return NextResponse.json({ member, demo: true, inviteSent: false }, { status: 201 });
  }

  const existingCount = await countMembers(ctx.workspace.id);
  if (plan.seats !== null && existingCount >= plan.seats) {
    return NextResponse.json(
      {
        error: "seat_limit",
        message: `Your ${plan.name} plan includes ${plan.seats} seats. Remove a member or upgrade to invite more.`,
        limit: plan.seats,
      },
      { status: 403 },
    );
  }

  const admin = createDbAdminClient();
  if (!admin) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  // Reuse an existing account, or create a claimable placeholder row.
  const { data: existingUser } = await admin
    .from("users")
    .select("id, email, name, password_hash, google_id, email_verified_at")
    .eq("email", email)
    .maybeSingle();

  let userId: string = existingUser?.id ?? randomUUID();
  if (!existingUser) {
    const { error: userError } = await admin.from("users").insert({
      id: userId,
      email,
      name: email.split("@")[0],
    });
    if (userError) {
      return NextResponse.json({ error: "invite_failed", message: userError.message }, { status: 500 });
    }
  }

  const { data: existingMember } = await admin
    .from("members")
    .select("id, status")
    .eq("workspace_id", ctx.workspace.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingMember?.status === "active") {
    return NextResponse.json(
      { error: "already_member", message: "That person is already a member of this workspace." },
      { status: 409 },
    );
  }

  const memberId: string = existingMember?.id ?? randomUUID();
  if (existingMember) {
    await admin
      .from("members")
      .update({ role, status: "invited", invited_by: ctx.user.id })
      .eq("id", memberId);
  } else {
    const { error: memberError } = await admin.from("members").insert({
      id: memberId,
      workspace_id: ctx.workspace.id,
      user_id: userId,
      email,
      full_name: email.split("@")[0],
      role,
      status: "invited",
      invited_by: ctx.user.id,
    });
    if (memberError) {
      return NextResponse.json({ error: "invite_failed", message: memberError.message }, { status: 500 });
    }
  }

  // One-time magic link doubles as the "accept invitation" action.
  const { token } = await createMagicLink(email, "/dashboard");
  const link = `${APP_URL.replace(/\/$/, "")}/auth/confirm?token=${encodeURIComponent(token)}&next=${encodeURIComponent("/dashboard")}`;

  let inviteSent = false;
  if (mailConfigured()) {
    const result = await sendInviteEmail(email, ctx.workspace.name, link);
    inviteSent = result.ok;
  }

  const member: MemberRecord = {
    id: memberId,
    name: email.split("@")[0],
    email,
    role,
    status: "invited",
  };

  // The link signs in as the invitee. The inviter may only see it for a brand-new
  // placeholder account (or in local development), never for someone's real one.
  const unclaimed =
    !existingUser || (!existingUser.password_hash && !existingUser.google_id && !existingUser.email_verified_at);
  const shareLink = !inviteSent && (devLinksAllowed() || (unclaimed && !mailConfigured() && (await onlyInvitedHere(userId, ctx.workspace.id))));

  return NextResponse.json(
    shareLink ? { member, inviteSent, devLink: link } : { member, inviteSent },
    { status: 201 },
  );
}

/** True when no other workspace is waiting on this placeholder account. */
async function onlyInvitedHere(userId: string, workspaceId: string) {
  const db = createDbClient();
  if (!db) return false;
  const { data } = await db.from("members").select("workspace_id").eq("user_id", userId);
  return (data ?? []).every((row: any) => row.workspace_id === workspaceId);
}

async function countMembers(workspaceId: string) {
  const db = createDbClient();
  if (!db) return 0;
  const { count } = await db
    .from("members")
    .select("*", { count: "exact", head: true })
    .eq("workspace_id", workspaceId);
  return count ?? 0;
}
