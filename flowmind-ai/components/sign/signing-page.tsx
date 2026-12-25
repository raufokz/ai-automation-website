"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, Printer, XCircle } from "lucide-react";
import { Markdown } from "@/components/docs/markdown";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/client-api";

interface SignDocument {
  title: string;
  body: string;
  bodyHash: string;
  senderName: string;
  signerName: string;
  signerEmail: string;
  status: "sent" | "signed" | "declined";
  signedName: string | null;
  signature: string | null;
  signedAt: string | null;
  signedIp: string | null;
  signedAgent: string | null;
}

export function SigningPage({ token }: { token: string }) {
  const [doc, setDoc] = useState<SignDocument | null>(null);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const load = useCallback(() => {
    api(`/api/public/sign/${token}`)
      .then((data) => setDoc(data.document))
      .catch((reason) => setError((reason as Error).message));
  }, [token]);

  useEffect(load, [load]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    return [
      ((event.clientX - box.left) * event.currentTarget.width) / box.width,
      ((event.clientY - box.top) * event.currentTarget.height) / box.height,
    ] as const;
  }

  function start(event: React.PointerEvent<HTMLCanvasElement>) {
    const pen = canvas.current?.getContext("2d");
    if (!pen) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    pen.lineWidth = 2.5;
    pen.lineCap = "round";
    pen.strokeStyle = "#111827";
    pen.beginPath();
    pen.moveTo(...point(event));
  }

  function move(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const pen = canvas.current!.getContext("2d")!;
    pen.lineTo(...point(event));
    pen.stroke();
    setDrawn(true);
  }

  function clear() {
    const board = canvas.current;
    board?.getContext("2d")?.clearRect(0, 0, board.width, board.height);
    setDrawn(false);
  }

  async function answer(body: unknown) {
    setBusy(true);
    setError("");
    try {
      await api(`/api/public/sign/${token}`, "POST", body);
      load();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#f9fafb] px-4 py-10 print:bg-white print:p-0">
      <Card className="mx-auto max-w-2xl p-6 sm:p-8 print:border-0 print:shadow-none">
        {!doc ? (
          <p className="text-sm text-muted-foreground">{error || "Loading..."}</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              From {doc.senderName} to {doc.signerName} ({doc.signerEmail})
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold text-[#1f2a47]">{doc.title}</h1>
            <div className="mt-4 border-y border-black/[0.08] py-4 text-sm">
              <Markdown source={doc.body} />
            </div>

            {doc.status === "signed" ? (
              <div className="mt-5 space-y-2">
                <p className="flex items-center gap-2 text-sm font-medium text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" /> Signed by {doc.signedName}
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {doc.signature ? <img src={doc.signature} alt={`Signature of ${doc.signedName}`} className="h-24 rounded border border-black/[0.08] bg-white" /> : null}
                <p className="break-all text-[11px] leading-relaxed text-muted-foreground">
                  Signed at {doc.signedAt ? new Date(doc.signedAt).toUTCString() : ""} from {doc.signedIp} using {doc.signedAgent}.<br />
                  Document fingerprint (SHA-256): {doc.bodyHash}
                </p>
                <Button size="sm" variant="outline" onClick={() => window.print()} className="print:hidden">
                  <Printer className="h-3.5 w-3.5" /> Print or save as PDF
                </Button>
              </div>
            ) : doc.status === "declined" ? (
              <p className="mt-5 flex items-center gap-2 text-sm font-medium text-red-600">
                <XCircle className="h-4 w-4" /> {doc.signerName} declined to sign.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Type your full name" aria-label="Your full name" />
                <div>
                  <div className="mb-1 flex justify-between text-xs">
                    <span>Draw your signature</span>
                    <button type="button" onClick={clear} className="text-[#187adc]">
                      Clear
                    </button>
                  </div>
                  <canvas
                    ref={canvas}
                    width={600}
                    height={180}
                    aria-label="Signature pad"
                    onPointerDown={start}
                    onPointerMove={move}
                    onPointerUp={() => (drawing.current = false)}
                    className="w-full touch-none rounded-xl border border-dashed border-black/[0.2] bg-white"
                  />
                </div>
                <label className="flex items-start gap-2 text-xs">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
                  I have read this document and agree that my typed name and drawing are my electronic signature.
                </label>
                {error ? <p className="text-sm text-red-600">{error}</p> : null}
                <div className="flex gap-2">
                  <Button
                    disabled={busy || !agree || !drawn || name.trim().length < 2}
                    onClick={() => answer({ name, agree: true, signature: canvas.current!.toDataURL("image/png") })}
                  >
                    {busy ? "Saving..." : "Sign document"}
                  </Button>
                  <Button variant="ghost" disabled={busy} onClick={() => window.confirm("Decline to sign this document?") && answer({ decline: true })}>
                    Decline
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
