"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarCheck, Clock, Loader2, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface PageInfo {
  title: string;
  description: string;
  durationMinutes: number;
  location: string;
  timezone: string;
}

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");

export function PublicBooking({ slug }: { slug: string }) {
  const [page, setPage] = useState<PageInfo | null>(null);
  const [slots, setSlots] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState("");
  const [form, setForm] = useState({ name: "", email: "", notes: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ emailed: boolean; cancelUrl: string } | null>(null);

  const load = useCallback(async () => {
    const response = await fetch(`/api/public/book/${encodeURIComponent(slug)}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return setStatus("missing");
    const data = await response.json();
    setPage(data.page);
    setSlots(data.slots);
    setStatus("ready");
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const days = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const item of slots) grouped.set(dayKey(item), [...(grouped.get(dayKey(item)) ?? []), item]);
    return grouped;
  }, [slots]);
  const activeDay = days.has(day) ? day : (days.keys().next().value ?? "");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const response = await fetch(`/api/public/book/${encodeURIComponent(slug)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ start: slot, ...form }),
    }).catch(() => null);
    const data = await response?.json().catch(() => null);
    setBusy(false);
    if (!response?.ok) {
      setError(data?.message ?? "Could not book. Please try again.");
      if (response?.status === 409) {
        setSlot("");
        void load();
      }
      return;
    }
    setDone(data);
  }

  if (status !== "ready" || !page) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#f6f7fb] p-6 text-sm text-slate-500">
        {status === "loading" ? <Loader2 className="h-5 w-5 animate-spin" /> : "This booking page is not available."}
      </main>
    );
  }

  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <main className="min-h-screen bg-[#f6f7fb] px-4 py-10 text-[#1f2a47]">
      <Card className="mx-auto max-w-3xl p-6 sm:p-8">
        <h1 className="font-display text-2xl font-semibold">{page.title}</h1>
        {page.description ? <p className="mt-2 whitespace-pre-wrap text-sm text-slate-600">{page.description}</p> : null}
        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5" /> {page.durationMinutes} minutes
          </span>
          {page.location ? (
            <span className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5" /> {page.location}
            </span>
          ) : null}
          <span>Times are shown in your time zone ({zone}).</span>
        </div>

        {done ? (
          <div className="mt-8 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm">
            <p className="flex items-center gap-2 font-semibold text-emerald-800">
              <CalendarCheck className="h-4 w-4" /> Booked for {new Date(slot).toLocaleString()}
            </p>
            <p className="mt-2 text-emerald-900/80">
              {done.emailed ? "A confirmation with a calendar invite is on its way to your email." : "Please note the time: no confirmation email was sent."}
            </p>
            <a href={done.cancelUrl} className="mt-3 inline-block text-xs underline">
              Cancel this booking
            </a>
          </div>
        ) : !slots.length ? (
          <p className="mt-8 text-sm text-slate-500">There are no free times right now.</p>
        ) : (
          <div className="mt-6 space-y-5">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {Array.from(days.keys()).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setDay(key);
                    setSlot("");
                  }}
                  className={cn(
                    "shrink-0 rounded-xl border px-3 py-2 text-xs",
                    key === activeDay ? "border-[#3f7bf7] bg-[#3f7bf7] text-white" : "border-black/10 bg-white",
                  )}
                >
                  {new Date(days.get(key)![0]).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {(days.get(activeDay) ?? []).map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setSlot(item)}
                  className={cn(
                    "rounded-lg border px-2 py-2 text-xs",
                    item === slot ? "border-[#3f7bf7] bg-[#3f7bf7]/10 font-semibold" : "border-black/10 bg-white",
                  )}
                >
                  {new Date(item).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}
                </button>
              ))}
            </div>
            {slot ? (
              <form onSubmit={submit} className="grid gap-3 border-t border-black/5 pt-5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="b-name">Your name</Label>
                  <Input id="b-name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="b-email">Email</Label>
                  <Input id="b-email" type="email" required value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="b-notes">Anything we should know? (optional)</Label>
                  <Textarea id="b-notes" rows={3} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} />
                </div>
                {error ? <p className="text-xs text-red-600 sm:col-span-2">{error}</p> : null}
                <Button type="submit" disabled={busy} className="sm:col-span-2">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Confirm {new Date(slot).toLocaleString()}
                </Button>
              </form>
            ) : error ? (
              <p className="text-xs text-red-600">{error}</p>
            ) : null}
          </div>
        )}
      </Card>
    </main>
  );
}
