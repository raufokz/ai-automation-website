"use client";

import { useState } from "react";
import { Copy, FileAudio, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { DictateButton } from "@/components/studio/dictate-button";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { copyToClipboard } from "@/lib/utils";

const LANGUAGES = [
  ["en-US", "English"],
  ["ur-PK", "Urdu"],
  ["hi-IN", "Hindi"],
  ["ar-SA", "Arabic"],
  ["es-ES", "Spanish"],
  ["fr-FR", "French"],
  ["de-DE", "German"],
] as const;

export function TranscribeStudio({ demo }: { demo: boolean }) {
  const [text, setText] = useState("");
  const [language, setLanguage] = useState("en-US");
  const [busy, setBusy] = useState(false);
  const add = (more: string) => setText((current) => (current ? `${current} ${more}` : more));

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > 24 * 1024 * 1024) return toast.error("Files can be up to 24 MB.");
    setBusy(true);
    const form = new FormData();
    form.set("file", file);
    form.set("language", language.slice(0, 2));
    const response = await fetch("/api/studio/transcribe", { method: "POST", body: form }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setBusy(false);
    if (!response?.ok) return toast.error(data?.message ?? "Transcription failed.");
    add(data.text);
  }

  return (
    <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Language" className="h-9 rounded-xl border border-black/10 bg-white px-2 text-xs" value={language} onChange={(event) => setLanguage(event.target.value)}>
          {LANGUAGES.map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <DictateButton key={language} lang={language} onText={add} />
        {!demo ? (
          <Button asChild size="sm" variant="outline" disabled={busy}>
            <label className="cursor-pointer">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileAudio className="h-3.5 w-3.5" />}
              {busy ? "Transcribing…" : "Transcribe a file"}
              <input type="file" accept="audio/*,video/*" className="sr-only" onChange={(event) => { void upload(event.target.files?.[0]); event.target.value = ""; }} />
            </label>
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          disabled={!text}
          className="ml-auto"
          onClick={() => {
            void copyToClipboard(text);
            toast.success("Copied");
          }}
        >
          <Copy className="h-3.5 w-3.5" /> Copy
        </Button>
      </div>
      <Textarea value={text} onChange={(event) => setText(event.target.value)} rows={12} placeholder="Press Dictate and speak, or upload a recording (audio or video, up to 24 MB)." />
    </Card>
  );
}
