import "server-only";
import { safeFetch } from "./net-guard";

/**
 * Knowledge-base ingestion helpers.
 *
 * PDFs are parsed with `pdf-parse` (configured as a server external package),
 * URLs are fetched and stripped to readable text, and plain text is accepted
 * as-is. Every document is chunked so a chatbot can send a bounded context to
 * the model and report an honest chunk count.
 */

const MAX_CHARS = 500_000;
const CHUNK_SIZE = 1_500;
const CHUNK_OVERLAP = 180;

export function chunkText(text: string, size = CHUNK_SIZE, overlap = CHUNK_OVERLAP): string[] {
  const clean = text.replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!clean) return [];
  const capped = clean.slice(0, MAX_CHARS);
  const chunks: string[] = [];
  let start = 0;
  while (start < capped.length && chunks.length < 400) {
    const end = Math.min(capped.length, start + size);
    const slice = capped.slice(start, end).trim();
    if (slice) chunks.push(slice);
    if (end >= capped.length) break;
    start = Math.max(end - overlap, start + 1);
  }
  return chunks;
}

export function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

export async function extractUrlText(rawUrl: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await safeFetch(rawUrl, {
      signal: controller.signal,
      headers: { "User-Agent": "AI AutomationAI-KnowledgeBot/1.0 (+https://ai-automation-services.io)" },
    });
    if (!response.ok) {
      throw new Error(`The page returned HTTP ${response.status}.`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    if (!/text\/html|text\/plain|application\/xhtml/i.test(contentType)) {
      throw new Error(`Unsupported content type "${contentType || "unknown"}". Upload a PDF or paste text instead.`);
    }
    const body = await response.text();
    const text = /html/i.test(contentType) ? stripHtml(body) : body;
    if (!text.trim()) throw new Error("The page did not contain readable text.");
    return text;
  } finally {
    clearTimeout(timer);
  }
}

export async function extractFileText(file: File): Promise<string> {
  const buffer = Buffer.from(await file.arrayBuffer());
  const name = file.name.toLowerCase();

  if (name.endsWith(".pdf") || file.type === "application/pdf") {
    try {
      const pdfParse = (await import("pdf-parse")).default;
      const parsed = await pdfParse(buffer);
      const text = parsed.text ?? "";
      if (!text.trim()) throw new Error("empty");
      return text;
    } catch (error) {
      throw new Error(
        `Could not read that PDF${error instanceof Error && error.message !== "empty" ? ` (${error.message.slice(0, 120)})` : ""}. Try a text-based PDF or paste the content.`,
      );
    }
  }

  if (name.endsWith(".txt") || name.endsWith(".md") || name.endsWith(".csv") || /^text\//.test(file.type)) {
    const text = buffer.toString("utf8");
    if (!text.trim()) throw new Error("That file is empty.");
    return text;
  }

  throw new Error("Supported files are PDF, TXT, Markdown and CSV. For DOCX, export to PDF or paste the text.");
}
