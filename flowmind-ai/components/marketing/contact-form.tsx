"use client";

import { useState } from "react";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const FALLBACK_EMAIL = "hello@ai-automation-services.io";
const LABEL = "mb-1.5 block font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500";

export function ContactForm() {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");
  const [mailto, setMailto] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    // Always keep a way through: the same text as a prefilled email.
    const fallback = `mailto:${FALLBACK_EMAIL}?subject=${encodeURIComponent(`Message from ${data.name}`)}&body=${encodeURIComponent(data.message)}`;
    setState("sending");
    setError("");
    setMailto("");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const json = await response.json().catch(() => ({}));
      if (response.ok) {
        setState("sent");
        return;
      }
      setError(json.message ?? "Your message could not be sent.");
      if (response.status >= 500) setMailto(fallback);
    } catch {
      setError("Your message could not be sent.");
      setMailto(fallback);
    }
    setState("idle");
  }

  if (state === "sent") {
    return (
      <div role="status" className="mt-6 flex items-start gap-3 rounded-2xl bg-emerald-500/[0.08] p-5 text-[14px] text-[#1f2a47]">
        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
        Thank you, your message has been received. We usually reply within one business day.
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mt-6 space-y-4">
      <div>
        <label htmlFor="contact-name" className={LABEL}>Name</label>
        <Input id="contact-name" name="name" placeholder="Your name" maxLength={120} required />
      </div>
      <div>
        <label htmlFor="contact-email" className={LABEL}>Email</label>
        <Input id="contact-email" name="email" type="email" placeholder="you@company.com" maxLength={200} required />
      </div>
      <div>
        <label htmlFor="contact-message" className={LABEL}>Message</label>
        <textarea
          id="contact-message"
          name="message"
          required
          rows={5}
          maxLength={4000}
          placeholder="Tell us what you want to automate..."
          className="w-full rounded-2xl border border-black/[0.08] bg-white px-4 py-3 text-[14px] text-[#1f2a47] outline-none transition focus:border-[#3f7bf7]/40 focus:ring-4 focus:ring-[#3f7bf7]/[0.08]"
        />
      </div>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
      {error ? (
        <p role="alert" className="text-[13px] text-red-600">
          {error}{" "}
          {mailto ? (
            <a href={mailto} className="font-medium underline">
              Send it by email
            </a>
          ) : null}
        </p>
      ) : null}
      <Button type="submit" disabled={state === "sending"} className="braid-cta h-11 rounded-full px-6">
        {state === "sending" ? "Sending…" : "Send message"} <ArrowUpRight className="h-4 w-4" />
      </Button>
    </form>
  );
}
