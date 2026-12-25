import { NextResponse } from "next/server";
import { checkCredits, consumeCredits } from "@/lib/credits";
import { getChatbot, getChatbotDocuments } from "@/lib/data";
import { demoChatbots } from "@/lib/demo-data";
import { chunkText, extractFileText, extractUrlText } from "@/lib/ingest";
import { CREDIT_COSTS } from "@/lib/plans";
import { chatbotDocumentSchema, firstIssue } from "@/lib/schemas";
import { createDbClient } from "@/lib/db/client";
import { getWorkspaceContext } from "@/lib/workspace";
import type { ChatbotDocument } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET /api/chatbots/:id/documents — list knowledge sources. */
export async function GET(_request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  const documents = await getChatbotDocuments(ctx, params.id);
  return NextResponse.json({ documents, demo: ctx.demo });
}

/**
 * POST /api/chatbots/:id/documents
 *
 * Accepts multipart `file` uploads (PDF/TXT/MD/CSV) or JSON for URL/text
 * ingestion. The embedding job costs 3 credits and is blocked before any
 * parsing when the workspace cannot afford it.
 */
export async function POST(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();

  if (!(await botExists(ctx, params.id))) {
    return NextResponse.json({ error: "not_found", message: "Chatbot not found." }, { status: 404 });
  }

  const required = CREDIT_COSTS.embedding_job;
  const preflight = checkCredits(ctx, required);
  if (!preflight.ok) {
    return NextResponse.json(
      {
        error: "credits_exhausted",
        message: `Indexing a document needs ${required} credits and you have ${preflight.remaining ?? 0} left. Nothing was ingested or charged.`,
        required,
        remaining: preflight.remaining,
      },
      { status: 402 },
    );
  }

  let name = "";
  let sourceType: ChatbotDocument["sourceType"] = "txt";
  let sourceUrl: string | null = null;
  let text = "";

  const contentType = request.headers.get("content-type") ?? "";

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "missing_file", message: "Choose a file to upload." }, { status: 400 });
      }
      if (file.size > 12 * 1024 * 1024) {
        return NextResponse.json({ error: "file_too_large", message: "Files must be 12 MB or smaller." }, { status: 413 });
      }
      name = file.name;
      sourceType = file.name.toLowerCase().endsWith(".pdf") ? "pdf" : "txt";
      text = await extractFileText(file);
    } else {
      const json = await request.json().catch(() => null);
      const parsed = chatbotDocumentSchema.safeParse(json);
      if (!parsed.success) {
        return NextResponse.json({ error: "invalid_document", message: firstIssue(parsed.error) }, { status: 400 });
      }
      sourceType = parsed.data.sourceType;
      sourceUrl = parsed.data.sourceUrl ?? null;

      if (sourceType === "url") {
        if (!sourceUrl) {
          return NextResponse.json({ error: "missing_url", message: "Enter the URL to ingest." }, { status: 400 });
        }
        name = parsed.data.name || sourceUrl;
        text = await extractUrlText(sourceUrl);
      } else {
        if (!parsed.data.content?.trim()) {
          return NextResponse.json(
            { error: "missing_content", message: "Paste the text to ingest or upload a file." },
            { status: 400 },
          );
        }
        name = parsed.data.name || "Pasted content";
        text = parsed.data.content;
      }
    }
  } catch (error) {
    return NextResponse.json(
      { error: "ingest_failed", message: error instanceof Error ? error.message : "Could not read that document." },
      { status: 422 },
    );
  }

  const chunks = chunkText(text);
  if (chunks.length === 0) {
    return NextResponse.json({ error: "empty_document", message: "That document did not contain readable text." }, { status: 422 });
  }

  const document: ChatbotDocument = {
    id: ctx.demo ? `doc_demo_${crypto.randomUUID()}` : crypto.randomUUID(),
    chatbotId: params.id,
    name: name.slice(0, 200),
    sourceType,
    sourceUrl,
    chunkCount: chunks.length,
    status: "ready",
    createdAt: new Date().toISOString(),
  };

  if (!ctx.demo) {
    const db = createDbClient();
    if (!db) {
      return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
    }

    const { error } = await db.from("chatbot_documents").insert({
      id: document.id,
      workspace_id: ctx.workspace.id,
      chatbot_id: params.id,
      name: document.name,
      source_type: document.sourceType,
      source_url: document.sourceUrl,
      chunk_count: document.chunkCount,
      status: "ready",
      content: text.slice(0, 500_000),
      created_by: ctx.user.id,
    });

    if (error) {
      return NextResponse.json({ error: "ingest_failed", message: error.message }, { status: 500 });
    }
  }

  const charge = await consumeCredits(ctx, {
    action: "embedding_job",
    metadata: { chatbot_id: params.id, document: document.name, chunks: document.chunkCount },
  });

  return NextResponse.json(
    {
      document,
      creditsUsed: required,
      creditsRemaining: charge.remaining,
      creditWarning: charge.ok ? undefined : charge.message,
      demo: ctx.demo,
    },
    { status: 201 },
  );
}

/** DELETE /api/chatbots/:id/documents?documentId=... */
export async function DELETE(request: Request, props: { params: Promise<{ id: string }> }) {
  const params = await props.params;
  const ctx = await getWorkspaceContext();
  const documentId = new URL(request.url).searchParams.get("documentId");
  if (!documentId) {
    return NextResponse.json({ error: "missing_document", message: "documentId is required." }, { status: 400 });
  }

  if (ctx.demo) {
    return NextResponse.json({ ok: true, deleted: documentId, demo: true });
  }

  const db = createDbClient();
  if (!db) {
    return NextResponse.json({ error: "db_unavailable", message: "Database is not configured." }, { status: 500 });
  }

  const { error } = await db
    .from("chatbot_documents")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("chatbot_id", params.id)
    .eq("id", documentId);

  if (error) {
    return NextResponse.json({ error: "delete_failed", message: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, deleted: documentId });
}

async function botExists(ctx: Awaited<ReturnType<typeof getWorkspaceContext>>, id: string) {
  if (ctx.demo) {
    return demoChatbots.some((bot) => bot.id === id) || id.startsWith("bot_demo_");
  }
  return Boolean(await getChatbot(ctx, id));
}
