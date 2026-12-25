"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Play, Square, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";

/** Kokoro is an open (Apache-2.0) voice model that runs inside the browser. */
const KOKORO_URL = "https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm";
const KOKORO_MODEL = "onnx-community/Kokoro-82M-v1.0-ONNX";
const KOKORO_VOICES = [
  ["af_heart", "Heart · US woman"],
  ["af_bella", "Bella · US woman"],
  ["am_michael", "Michael · US man"],
  ["am_fenrir", "Fenrir · US man"],
  ["bf_emma", "Emma · British woman"],
  ["bm_george", "George · British man"],
] as const;
const SELECT = "h-9 rounded-xl border border-black/10 bg-white px-2 text-xs";

/** Sentences packed into pieces the model can read in one go. */
function pieces(text: string) {
  const out: string[] = [];
  for (const sentence of text.match(/[^.!?\n۔]+[.!?۔]*\n?/g) ?? [text]) {
    for (let rest = sentence.trim(); rest; rest = rest.slice(300)) {
      const part = rest.slice(0, 300);
      if (out.length && out[out.length - 1].length + part.length < 300) out[out.length - 1] += ` ${part}`;
      else out.push(part);
    }
  }
  return out;
}

function toWav(chunks: Float32Array[], rate: number) {
  const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const view = new DataView(new ArrayBuffer(44 + length * 2));
  const text = (at: number, value: string) => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, "RIFF");
  view.setUint32(4, 36 + length * 2, true);
  text(8, "WAVE");
  text(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, "data");
  view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      view.setInt16(offset, Math.max(-1, Math.min(1, sample)) * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

export function VoiceStudio() {
  const [text, setText] = useState("");
  const [deviceVoices, setDeviceVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [deviceVoice, setDeviceVoice] = useState("");
  const [rate, setRate] = useState(1);
  const [speaking, setSpeaking] = useState(false);
  const [voice, setVoice] = useState<string>("af_heart");
  const [progress, setProgress] = useState("");
  const [audio, setAudio] = useState("");
  const model = useRef<any>(null);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const load = () => setDeviceVoices(window.speechSynthesis.getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", load);
      window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => () => URL.revokeObjectURL(audio), [audio]);

  function speak() {
    if (!("speechSynthesis" in window)) return toast.error("This browser cannot read text aloud.");
    window.speechSynthesis.cancel();
    if (speaking) return setSpeaking(false);
    const queue = pieces(text);
    queue.forEach((part, index) => {
      const line = new SpeechSynthesisUtterance(part);
      const chosen = deviceVoices.find((item) => item.voiceURI === deviceVoice);
      if (chosen) {
        line.voice = chosen;
        line.lang = chosen.lang;
      }
      line.rate = rate;
      if (index === queue.length - 1) line.onend = () => setSpeaking(false);
      window.speechSynthesis.speak(line);
    });
    setSpeaking(queue.length > 0);
  }

  async function createFile() {
    try {
      if (!model.current) {
        setProgress("Downloading the voice model (about 90 MB, first time only)…");
        const library = await import(/* webpackIgnore: true */ KOKORO_URL);
        model.current = await library.KokoroTTS.from_pretrained(KOKORO_MODEL, { dtype: "q8", device: "wasm" });
      }
      const parts = pieces(text);
      const chunks: Float32Array[] = [];
      let sampleRate = 24_000;
      for (let index = 0; index < parts.length; index += 1) {
        setProgress(`Speaking part ${index + 1} of ${parts.length}…`);
        const result = await model.current.generate(parts[index], { voice, speed: rate });
        chunks.push(result.audio);
        sampleRate = result.sampling_rate;
      }
      setAudio(URL.createObjectURL(toWav(chunks, sampleRate)));
    } catch (error) {
      model.current = null;
      toast.error(`Could not create audio: ${(error as Error).message}`);
    } finally {
      setProgress("");
    }
  }

  return (
    <Card className="space-y-4 p-4">
      <Textarea value={text} onChange={(event) => setText(event.target.value)} rows={7} maxLength={5000} placeholder="Type or paste the text to be spoken…" />
      <label className="flex items-center gap-2 text-xs text-slate-600">
        Speed {rate.toFixed(1)}×
        <input type="range" min={0.6} max={1.6} step={0.1} value={rate} onChange={(event) => setRate(Number(event.target.value))} />
      </label>

      <div className="rounded-xl border border-black/[0.07] p-3">
        <p className="mb-2 text-xs font-semibold text-[#1f2a47]">Listen now (voices on this device, many languages)</p>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Device voice" className={`${SELECT} max-w-xs`} value={deviceVoice} onChange={(event) => setDeviceVoice(event.target.value)}>
            <option value="">Default voice</option>
            {deviceVoices.map((item) => (
              <option key={item.voiceURI} value={item.voiceURI}>
                {item.name} ({item.lang})
              </option>
            ))}
          </select>
          <Button size="sm" variant="outline" onClick={speak} disabled={!text.trim()}>
            {speaking ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />} {speaking ? "Stop" : "Play"}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-black/[0.07] p-3">
        <p className="mb-2 text-xs font-semibold text-[#1f2a47]">Make a downloadable voice-over (English, runs on your computer)</p>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Voice" className={SELECT} value={voice} onChange={(event) => setVoice(event.target.value)}>
            {KOKORO_VOICES.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
          <Button size="sm" onClick={createFile} disabled={!text.trim() || Boolean(progress)}>
            {progress ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wand2 className="h-3.5 w-3.5" />} Create audio
          </Button>
          {progress ? <span className="self-center text-xs text-slate-500">{progress}</span> : null}
        </div>
        {audio ? (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <audio controls src={audio} className="max-w-full" />
            <Button asChild size="sm" variant="outline">
              <a href={audio} download="voice-over.wav">
                <Download className="h-3.5 w-3.5" /> Download
              </a>
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
