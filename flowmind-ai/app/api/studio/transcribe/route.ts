import { NextResponse } from "next/server";
import { fail, liveWorkspace } from "@/lib/api/guard";
import { rateLimited } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BYTES = 24 * 1024 * 1024;

/** Audio or video file to text with Whisper on Groq's free tier. */
export async function POST(request: Request) {
  const { ctx, response } = await liveWorkspace();
  if (!ctx) return response;
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) return fail("File transcription needs a free GROQ_API_KEY (console.groq.com). Live dictation works without it.", 503, "ai_unavailable");
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES + 100_000) return fail("Files can be up to 24 MB.", 413);
  if (rateLimited(`transcribe:${ctx.workspace.id}`, 30, 3600)) return fail("Transcription limit reached for this hour.", 429, "rate_limited");

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || !file.size) return fail("Choose an audio file.");
  if (file.size > MAX_BYTES) return fail("Files can be up to 24 MB.", 413);

  const upstream = new FormData();
  upstream.set("file", file, file.name || "audio.webm");
  upstream.set("model", process.env.GROQ_STT_MODEL?.trim() || "whisper-large-v3-turbo");
  upstream.set("response_format", "json");
  const language = String(form?.get("language") ?? "");
  if (/^[a-z]{2}$/.test(language)) upstream.set("language", language);

  const result = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    signal: AbortSignal.timeout(55_000),
    headers: { Authorization: `Bearer ${key}` },
    body: upstream,
  }).catch(() => null);
  const json: any = await result?.json().catch(() => null);
  if (!result?.ok) return fail(json?.error?.message ?? "Transcription failed.", 502, "transcribe_failed");
  return NextResponse.json({ text: String(json?.text ?? "").trim() });
}
