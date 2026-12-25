"use client";

import { useState } from "react";
import { Download, ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";

const SIZES = { Square: [1024, 1024], Wide: [1280, 720], Tall: [720, 1280] } as const;

interface Picture {
  src: string;
  prompt: string;
  loading: boolean;
}

export function ImageStudio({ demo }: { demo: boolean }) {
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState<keyof typeof SIZES>("Square");
  const [pictures, setPictures] = useState<Picture[]>([]);
  const [busy, setBusy] = useState(false);

  const pollinations = (text: string) => {
    const [width, height] = SIZES[size];
    const seed = Math.floor(Math.random() * 1_000_000);
    return `https://image.pollinations.ai/prompt/${encodeURIComponent(text)}?width=${width}&height=${height}&seed=${seed}&nologo=true`;
  };

  async function create(event: React.FormEvent) {
    event.preventDefault();
    const text = prompt.trim();
    if (text.length < 3) return;
    setBusy(true);
    try {
      const result = demo ? { provider: "pollinations", image: "" } : await api<{ provider: string; image?: string }>("/api/studio/image", "POST", { prompt: text });
      const fromServer = result.provider === "cloudflare" && result.image;
      const src = fromServer ? result.image! : pollinations(text);
      setPictures((current) => [{ src, prompt: text, loading: !fromServer }, ...current].slice(0, 12));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const loaded = (src: string) => setPictures((current) => current.map((item) => (item.src === src ? { ...item, loading: false } : item)));
  const failed = (src: string) => {
    setPictures((current) => current.filter((item) => item.src !== src));
    toast.error("The free image service is busy. Wait 15 seconds and try again.");
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <form onSubmit={create} className="space-y-3">
          <Textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={3} maxLength={1500} placeholder="A flat illustration of a small team planning a product launch, blue and white" />
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(SIZES) as (keyof typeof SIZES)[]).map((key) => (
              <Button key={key} type="button" size="sm" variant={size === key ? "default" : "outline"} onClick={() => setSize(key)}>
                {key}
              </Button>
            ))}
            <Button type="submit" size="sm" disabled={busy || prompt.trim().length < 3} className="ml-auto">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />} Create image
            </Button>
          </div>
          <p className="text-[11px] text-slate-500">
            Your description is sent to a free image service (Pollinations, or Cloudflare if set up). Do not include private information. An image can take up to a minute.
          </p>
        </form>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {pictures.map((picture) => (
          <Card key={picture.src} className="overflow-hidden">
            <div className="relative min-h-[180px] bg-slate-100">
              {picture.loading ? <Loader2 className="absolute left-1/2 top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 animate-spin text-slate-400" /> : null}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={picture.src} alt={picture.prompt} referrerPolicy="no-referrer" onLoad={() => loaded(picture.src)} onError={() => failed(picture.src)} className="h-auto w-full" />
            </div>
            <div className="flex items-center justify-between gap-2 p-3">
              <p className="truncate text-xs text-slate-500">{picture.prompt}</p>
              <Button asChild size="sm" variant="ghost">
                <a href={picture.src} download="image.jpg" target="_blank" rel="noreferrer" aria-label="Download image">
                  <Download className="h-3.5 w-3.5" />
                </a>
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
