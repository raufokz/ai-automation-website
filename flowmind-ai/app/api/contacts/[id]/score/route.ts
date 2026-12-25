import { NextResponse } from "next/server";
import { demoLeadScore, openAiChat, openAiConfigured } from "@/lib/ai";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { demoContacts } from "@/lib/demo-data";
import { CREDIT_COSTS } from "@/lib/plans";
import { contactScoreSchema } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { Contact } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/contacts/:id/score — AI lead scoring (2 credits).
 * The balance is checked before the model call and charged after success.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  const body = await request.json().catch(() => ({}));
  const snapshot = contactScoreSchema.safeParse(body).success
    ? contactScoreSchema.parse(body).contact
    : undefined;

  const contact = await resolveContact(ctx, params.id, snapshot);
  if (!contact) {
    return NextResponse.json({ error: "not_found", message: "Contact not found." }, { status: 404 });
  }

  const required = CREDIT_COSTS.ai_lead_score;
  const preflight = checkCredits(ctx, required);
  if (!preflight.ok) {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `AI lead scoring costs ${required} credits and you have ${preflight.remaining ?? 0} left. Nothing was scored or charged.`,
        required,
        remaining: preflight.remaining,
      },
      { status: 402 },
    );
  }

  let result: { score: number; tier: string; reason: string };
  try {
    if (ctx.demo) {
      result = demoLeadScore(contact);
    } else {
      if (!openAiConfigured()) {
        return NextResponse.json(
          { error: "ai_unavailable", message: "OPENAI_API_KEY is not configured. Nothing was scored or charged." },
          { status: 503 },
        );
      }
      const text = await openAiChat({
        model: "gpt-4o-mini",
        temperature: 0.2,
        maxTokens: 260,
        messages: [
          {
            role: "system",
            content:
              "You score B2B sales leads from 0 to 100. Return strict JSON only: {\"score\": number, \"tier\": \"hot\"|\"warm\"|\"cold\", \"reason\": string}. Base the score on deal value, stage, company fit, tags and notes. Never invent facts.",
          },
          {
            role: "user",
            content: JSON.stringify({
              name: contact.name,
              company: contact.company,
              email: contact.email,
              stage: contact.stage,
              value: contact.value,
              tags: contact.tags,
              notes: contact.notes,
            }),
          },
        ],
      });
      result = parseScore(text, demoLeadScore(contact));
    }
  } catch (error) {
    return NextResponse.json(
      { error: "score_failed", message: error instanceof Error ? error.message : "Scoring failed. Nothing was charged." },
      { status: 502 },
    );
  }

  const charge = await consumeCredits(ctx, {
    action: "ai_lead_score",
    metadata: { contact_id: params.id, contact_name: contact.name, score: result.score },
  });

  if (!ctx.demo) {
    const db = createDbClient();
    if (db) {
      await db
        .from("contacts")
        .update({ score: result.score, updated_at: new Date().toISOString() })
        .eq("workspace_id", ctx.workspace.id)
        .eq("id", params.id);
    }
  }

  return NextResponse.json({
    ...result,
    creditsUsed: required,
    creditsRemaining: charge.remaining,
    demo: ctx.demo,
  });
}

async function resolveContact(
  ctx: Awaited<ReturnType<typeof getWorkspaceContext>>,
  id: string,
  snapshot?: { name: string; email?: string; company?: string; value?: number; stage?: "new" | "contacted" | "qualified" | "won" | "lost"; tags?: string[]; notes?: string },
): Promise<Contact | null> {
  if (ctx.demo) {
    const seeded = demoContacts.find((contact) => contact.id === id);
    if (seeded) return seeded;
    if (!snapshot) return null;
    return {
      id,
      name: snapshot.name,
      email: snapshot.email ?? "",
      company: snapshot.company ?? "",
      phone: "",
      stage: snapshot.stage ?? "new",
      tags: snapshot.tags ?? [],
      notes: snapshot.notes ?? "",
      score: 0,
      value: snapshot.value ?? 0,
      source: "Manual",
      lastContactedAt: new Date().toISOString(),
      followUpAt: null,
      createdAt: new Date().toISOString(),
    };
  }

  const db = createDbClient();
  if (!db) return null;
  const { data } = await db
    .from("contacts")
    .select("id, name, email, company, phone, stage, tags, notes, score, value, source, last_contacted_at, follow_up_at, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return {
    id: data.id,
    name: data.name,
    email: data.email ?? "",
    company: data.company ?? "",
    phone: data.phone ?? "",
    stage: data.stage ?? "new",
    tags: data.tags ?? [],
    notes: data.notes ?? "",
    score: data.score ?? 0,
    value: Number(data.value ?? 0),
    source: data.source ?? "",
    lastContactedAt: data.last_contacted_at ?? data.created_at,
    followUpAt: data.follow_up_at,
    createdAt: data.created_at,
  };
}

function parseScore(text: string, fallback: { score: number; tier: string; reason: string }) {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return fallback;
  try {
    const json = JSON.parse(match[0]) as { score?: unknown; tier?: unknown; reason?: unknown };
    const score = Math.max(0, Math.min(100, Math.round(Number(json.score))));
    if (!Number.isFinite(score)) return fallback;
    const tier = json.tier === "hot" || json.tier === "warm" || json.tier === "cold" ? json.tier : score >= 80 ? "hot" : score >= 60 ? "warm" : "cold";
    return {
      score,
      tier,
      reason: typeof json.reason === "string" && json.reason.trim() ? json.reason.trim().slice(0, 600) : fallback.reason,
    };
  } catch {
    return fallback;
  }
}
