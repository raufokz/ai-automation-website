"use client";

import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/**
 * Speak instead of type, using the speech recognition built into Chrome, Edge
 * and Safari. Free and needs no key; the browser's own speech service does the
 * listening.
 */
export function DictateButton({ onText, lang }: { onText: (text: string) => void; lang?: string }) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const recognition = useRef<any>(null);
  const handler = useRef(onText);
  handler.current = onText;

  useEffect(() => {
    setSupported("SpeechRecognition" in window || "webkitSpeechRecognition" in window);
    return () => recognition.current?.abort();
  }, []);

  if (!supported) return null;

  function toggle() {
    if (listening) {
      recognition.current?.stop();
      return;
    }
    const Recognition = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
    const session = new Recognition();
    session.continuous = true;
    session.interimResults = false;
    session.lang = lang || navigator.language || "en-US";
    session.onresult = (event: any) => {
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        if (event.results[index].isFinal) handler.current(String(event.results[index][0].transcript).trim());
      }
    };
    session.onerror = (event: any) => {
      if (event.error !== "aborted" && event.error !== "no-speech") {
        toast.error(event.error === "not-allowed" ? "Allow microphone access to dictate." : `Dictation stopped: ${event.error}`);
      }
    };
    session.onend = () => setListening(false);
    recognition.current = session;
    session.start();
    setListening(true);
  }

  return (
    <Button type="button" size="sm" variant={listening ? "default" : "outline"} onClick={toggle} aria-pressed={listening}>
      {listening ? <Square className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
      {listening ? "Stop" : "Dictate"}
    </Button>
  );
}
