"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import { copyToClipboard, slugify } from "@/lib/utils";

interface PageRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  durationMinutes: number;
  bufferMinutes: number;
  noticeHours: number;
  daysAhead: number;
  location: string;
  timezone: string;
  availability: Record<string, [string, string]>;
  active: boolean;
}

interface BookingRow {
  id: string;
  name: string;
  email: string;
  notes: string;
  title: string;
  startsAt: string;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const blank = (): Omit<PageRow, "id"> => ({
  slug: "",
  title: "",
  description: "",
  durationMinutes: 30,
  bufferMinutes: 0,
  noticeHours: 4,
  daysAhead: 30,
  location: "",
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  availability: { "1": ["09:00", "17:00"], "2": ["09:00", "17:00"], "3": ["09:00", "17:00"], "4": ["09:00", "17:00"], "5": ["09:00", "17:00"] },
  active: true,
});

export function BookingsView({ role }: { role: string }) {
  const [pages, setPages] = useState<PageRow[] | null>(null);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [editing, setEditing] = useState<(Omit<PageRow, "id"> & { id?: string }) | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await api<{ pages: PageRow[]; bookings: BookingRow[] }>("/api/bookings/pages");
      setPages(data.pages);
      setBookings(data.bookings);
    } catch (error) {
      setPages([]);
      toast.error((error as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const link = (slug: string) => `${window.location.origin}/book/${slug}`;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    try {
      const { id, ...body } = editing;
      await api(id ? `/api/bookings/pages/${id}` : "/api/bookings/pages", id ? "PUT" : "POST", {
        ...body,
        slug: body.slug || slugify(body.title),
      });
      toast.success("Booking page saved");
      setEditing(null);
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(url: string, question: string) {
    if (!window.confirm(question)) return;
    try {
      await api(url, "DELETE");
      await load();
    } catch (error) {
      toast.error((error as Error).message);
    }
  }

  const set = (patch: Partial<PageRow>) => setEditing((current) => (current ? { ...current, ...patch } : current));

  return (
    <div>
      <PageHeader
        title="Bookings"
        description="Share a link and let people pick a free time. Each booking goes into your CRM and both sides get a calendar invite by email."
        actions={
          <Button size="sm" onClick={() => setEditing(blank())}>
            <Plus className="h-3.5 w-3.5" /> New booking page
          </Button>
        }
      />

      <div className="grid gap-3 md:grid-cols-2">
        {pages?.length === 0 ? (
          <Card className="p-5 text-sm text-slate-500">No booking page yet. Create one and share its link.</Card>
        ) : null}
        {pages?.map((page) => (
          <Card key={page.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[#1f2a47]">{page.title}</p>
                <p className="truncate text-xs text-slate-500">
                  {page.durationMinutes} min · /book/{page.slug}
                </p>
              </div>
              <Badge variant="outline">{page.active ? "Live" : "Off"}</Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  void copyToClipboard(link(page.slug));
                  toast.success("Link copied");
                }}
              >
                <Copy className="h-3.5 w-3.5" /> Copy link
              </Button>
              <Button asChild size="sm" variant="outline">
                <a href={`/book/${page.slug}`} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" /> Open
                </a>
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEditing(page)}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
              {role !== "member" ? (
                <Button size="sm" variant="ghost" onClick={() => remove(`/api/bookings/pages/${page.id}`, `Delete "${page.title}" and its bookings?`)}>
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </Button>
              ) : null}
            </div>
          </Card>
        ))}
      </div>

      <h3 className="mb-2 mt-8 text-sm font-semibold text-[#1f2a47]">Upcoming bookings</h3>
      <Card className="divide-y divide-black/5">
        {!bookings.length ? <p className="p-4 text-xs text-slate-500">Nothing booked yet.</p> : null}
        {bookings.map((booking) => (
          <div key={booking.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#1f2a47]">
                {new Date(booking.startsAt).toLocaleString()} · {booking.title}
              </p>
              <p className="truncate text-xs text-slate-500">
                {booking.name} · {booking.email}
                {booking.notes ? ` · ${booking.notes}` : ""}
              </p>
            </div>
            <Button size="sm" variant="outline" onClick={() => remove(`/api/bookings/${booking.id}`, `Cancel ${booking.name}'s booking and email them?`)}>
              Cancel booking
            </Button>
          </div>
        ))}
      </Card>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => (!open ? setEditing(null) : null)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editing?.id ? "Edit booking page" : "New booking page"}</DialogTitle>
            <DialogDescription>Times are in the zone you choose here; visitors see them in their own.</DialogDescription>
          </DialogHeader>
          {editing ? (
            <form onSubmit={save} className="grid gap-3 sm:grid-cols-2">
              <Field label="Title">
                <Input required value={editing.title} onChange={(event) => set({ title: event.target.value })} placeholder="30 minute intro call" />
              </Field>
              <Field label="Link name">
                <Input value={editing.slug} onChange={(event) => set({ slug: event.target.value })} placeholder={slugify(editing.title) || "intro-call"} />
              </Field>
              <div className="sm:col-span-2">
                <Field label="Description">
                  <Textarea rows={2} value={editing.description} onChange={(event) => set({ description: event.target.value })} />
                </Field>
              </div>
              <Field label="Length (minutes)">
                <Input type="number" min={5} max={480} value={editing.durationMinutes} onChange={(event) => set({ durationMinutes: Number(event.target.value) })} />
              </Field>
              <Field label="Gap between bookings (minutes)">
                <Input type="number" min={0} max={240} value={editing.bufferMinutes} onChange={(event) => set({ bufferMinutes: Number(event.target.value) })} />
              </Field>
              <Field label="Minimum notice (hours)">
                <Input type="number" min={0} max={720} value={editing.noticeHours} onChange={(event) => set({ noticeHours: Number(event.target.value) })} />
              </Field>
              <Field label="Bookable days ahead">
                <Input type="number" min={1} max={90} value={editing.daysAhead} onChange={(event) => set({ daysAhead: Number(event.target.value) })} />
              </Field>
              <Field label="Location or meeting link">
                <Input value={editing.location} onChange={(event) => set({ location: event.target.value })} placeholder="https://meet.google.com/..." />
              </Field>
              <Field label="Time zone">
                <Input value={editing.timezone} onChange={(event) => set({ timezone: event.target.value })} placeholder="Asia/Karachi" />
              </Field>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Weekly hours</Label>
                {DAYS.map((name, index) => {
                  const key = String(index);
                  const range = editing.availability[key];
                  const update = (value: [string, string] | null) => {
                    const next = { ...editing.availability };
                    if (value) next[key] = value;
                    else delete next[key];
                    set({ availability: next });
                  };
                  return (
                    <div key={key} className="flex items-center gap-2 text-xs">
                      <label className="flex w-28 items-center gap-2">
                        <input type="checkbox" checked={Boolean(range)} onChange={(event) => update(event.target.checked ? ["09:00", "17:00"] : null)} />
                        {name}
                      </label>
                      {range ? (
                        <>
                          <Input type="time" className="h-8 w-28" value={range[0]} onChange={(event) => update([event.target.value, range[1]])} />
                          <span>to</span>
                          <Input type="time" className="h-8 w-28" value={range[1]} onChange={(event) => update([range[0], event.target.value])} />
                        </>
                      ) : (
                        <span className="text-slate-400">Closed</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <label className="flex items-center gap-2 text-xs sm:col-span-2">
                <input type="checkbox" checked={editing.active} onChange={(event) => set({ active: event.target.checked })} />
                Accept bookings
              </label>
              <DialogFooter className="sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                  Close
                </Button>
                <Button type="submit" disabled={busy}>
                  Save
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      {children}
    </div>
  );
}
