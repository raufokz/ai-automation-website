"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Download, Loader2, Pause, Play, Square, Trash2, UploadCloud, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";
import { CHUNK_BYTES, MAX_RECORDING_BYTES } from "@/lib/recordings";
import { copyToClipboard } from "@/lib/utils";

interface Saved {
  id: string;
  title: string;
  size: number;
  duration: number;
  token: string;
  createdAt: string;
}

interface Take {
  blob: Blob;
  url: string;
  seconds: number;
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const megabytes = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

export function Recorder({ demo }: { demo: boolean }) {
  const [state, setState] = useState<"idle" | "recording" | "paused">("idle");
  const [seconds, setSeconds] = useState(0);
  const [mic, setMic] = useState(true);
  const [take, setTake] = useState<Take | null>(null);
  const [title, setTitle] = useState("");
  const [upload, setUpload] = useState<number | null>(null);
  const [saved, setSaved] = useState<Saved[]>([]);
  const recorder = useRef<MediaRecorder | null>(null);
  const cleanup = useRef<() => void>(() => {});
  const elapsed = useRef(0);

  const load = useCallback(async () => {
    if (demo) return;
    try {
      setSaved((await api<{ recordings: Saved[] }>("/api/recordings")).recordings);
    } catch (error) {
      toast.error((error as Error).message);
    }
  }, [demo]);

  useEffect(() => {
    void load();
    return () => cleanup.current();
  }, [load]);

  useEffect(() => {
    if (state !== "recording") return;
    const timer = window.setInterval(() => {
      elapsed.current += 1;
      setSeconds(elapsed.current);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state]);

  useEffect(() => () => URL.revokeObjectURL(take?.url ?? ""), [take]);

  async function start() {
    if (!navigator.mediaDevices?.getDisplayMedia || !("MediaRecorder" in window)) {
      return toast.error("Screen recording needs a desktop browser such as Chrome, Edge or Firefox.");
    }
    let screen: MediaStream;
    try {
      screen = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 24 }, audio: true });
    } catch {
      return; // The person closed the picker.
    }
    let voice: MediaStream | null = null;
    if (mic) {
      voice = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
      if (!voice) toast.message("Recording without a microphone: access was not allowed.");
    }

    // Tab sound and microphone are mixed into one track; only the first is kept otherwise.
    const sources = [screen, voice].filter((stream): stream is MediaStream => Boolean(stream?.getAudioTracks().length));
    let audio = sources[0]?.getAudioTracks() ?? [];
    let mixer: AudioContext | null = null;
    if (sources.length > 1) {
      mixer = new AudioContext();
      const output = mixer.createMediaStreamDestination();
      for (const stream of sources) mixer.createMediaStreamSource(stream).connect(output);
      audio = output.stream.getAudioTracks();
    }

    const stream = new MediaStream([...screen.getVideoTracks(), ...audio]);
    const type = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((item) => MediaRecorder.isTypeSupported(item));
    const session = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 96_000 });
    const chunks: Blob[] = [];
    session.ondataavailable = (event) => event.data.size && chunks.push(event.data);
    session.onstop = () => {
      const blob = new Blob(chunks, { type: session.mimeType.split(";")[0] || "video/webm" });
      setTake({ blob, url: URL.createObjectURL(blob), seconds: elapsed.current });
      setTitle(`Recording ${new Date().toLocaleString()}`);
      setState("idle");
      cleanup.current();
    };
    cleanup.current = () => {
      [screen, voice].forEach((item) => item?.getTracks().forEach((track) => track.stop()));
      void mixer?.close().catch(() => {});
      cleanup.current = () => {};
    };
    // The browser's own "Stop sharing" button ends the recording too.
    screen.getVideoTracks()[0].onended = () => session.state !== "inactive" && session.stop();

    elapsed.current = 0;
    setSeconds(0);
    setTake(null);
    recorder.current = session;
    session.start(1000);
    setState("recording");
  }

  function pause() {
    const session = recorder.current;
    if (!session) return;
    if (session.state === "recording") {
      session.pause();
      setState("paused");
    } else {
      session.resume();
      setState("recording");
    }
  }

  async function save() {
    if (!take) return;
    setUpload(0);
    try {
      const { id } = await api<{ id: string }>("/api/recordings", "POST", {
        title: title.trim() || "Recording",
        mime: take.blob.type,
        size: take.blob.size,
        duration: take.seconds,
      });
      const count = Math.ceil(take.blob.size / CHUNK_BYTES);
      for (let seq = 0; seq < count; seq += 1) {
        const response = await fetch(`/api/recordings/${id}?seq=${seq}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: take.blob.slice(seq * CHUNK_BYTES, (seq + 1) * CHUNK_BYTES),
        });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "Upload failed.");
        setUpload(Math.round(((seq + 1) / count) * 100));
      }
      const { token } = await api<{ token: string }>(`/api/recordings/${id}`, "POST");
      await copyToClipboard(`${window.location.origin}/r/${token}`).catch(() => {});
      toast.success("Saved. The share link is copied.");
      setTake(null);
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setUpload(null);
    }
  }

  const tooBig = Boolean(take && take.blob.size > MAX_RECORDING_BYTES);

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <div className="flex flex-wrap items-center gap-2">
          {state === "idle" ? (
            <>
              <Button size="sm" onClick={start}>
                <Video className="h-3.5 w-3.5" /> Record screen
              </Button>
              <label className="flex items-center gap-2 text-xs text-slate-600">
                <input type="checkbox" checked={mic} onChange={(event) => setMic(event.target.checked)} /> Include my microphone
              </label>
            </>
          ) : (
            <>
              <span className="flex items-center gap-2 text-sm font-semibold text-red-600">
                <span className={`h-2.5 w-2.5 rounded-full bg-red-600 ${state === "recording" ? "animate-pulse" : ""}`} /> {clock(seconds)}
              </span>
              <Button size="sm" variant="outline" onClick={pause}>
                {state === "paused" ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {state === "paused" ? "Resume" : "Pause"}
              </Button>
              <Button size="sm" onClick={() => recorder.current?.stop()}>
                <Square className="h-3.5 w-3.5" /> Stop
              </Button>
            </>
          )}
        </div>

        {take ? (
          <div className="mt-4 space-y-3">
            <video controls src={take.url} className="max-h-[420px] w-full rounded-xl bg-black" />
            <div className="flex flex-wrap items-center gap-2">
              <Input value={title} onChange={(event) => setTitle(event.target.value)} className="h-9 max-w-xs text-xs" aria-label="Recording title" />
              <Button asChild size="sm" variant="outline">
                <a href={take.url} download={`${title || "recording"}.${take.blob.type.includes("mp4") ? "mp4" : "webm"}`}>
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
              </Button>
              {!demo ? (
                <Button size="sm" onClick={save} disabled={upload !== null || tooBig}>
                  {upload !== null ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5" />}
                  {upload !== null ? `Saving ${upload}%` : "Save and get link"}
                </Button>
              ) : null}
              <span className="text-xs text-slate-500">{megabytes(take.blob.size)}</span>
            </div>
            {tooBig ? <p className="text-xs text-amber-700">Over the 60 MB sharing limit: download it instead, or record a shorter clip.</p> : null}
          </div>
        ) : null}
      </Card>

      {!demo && saved.length ? (
        <Card className="divide-y divide-black/5">
          {saved.map((item) => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <a href={`/r/${item.token}`} target="_blank" rel="noreferrer" className="text-sm font-medium text-[#1f2a47] underline-offset-2 hover:underline">
                  {item.title}
                </a>
                <p className="text-xs text-slate-500">
                  {clock(item.duration)} · {megabytes(item.size)} · {new Date(item.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void copyToClipboard(`${window.location.origin}/r/${item.token}`);
                    toast.success("Link copied. Anyone with it can watch.");
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Link
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={`Delete ${item.title}`}
                  onClick={async () => {
                    if (!window.confirm(`Delete "${item.title}"? Its link stops working.`)) return;
                    await api(`/api/recordings/${item.id}`, "DELETE").catch((error) => toast.error(error.message));
                    await load();
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </Card>
      ) : null}
    </div>
  );
}
