"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/client-api";
import type { FormField } from "@/lib/forms";
import { cn } from "@/lib/utils";

interface PublicFormData {
  title: string;
  description: string;
  fields: FormField[];
  thanks: string;
}

export function PublicForm({ slug }: { slug: string }) {
  const [form, setForm] = useState<PublicFormData | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [trap, setTrap] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    api(`/api/public/form/${slug}`)
      .then((data) => setForm(data.form))
      .catch((reason) => setError((reason as Error).message));
  }, [slug]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(`/api/public/form/${slug}`, "POST", { values, website: trap });
      setDone(true);
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const set = (id: string, value: string | boolean) => setValues((current) => ({ ...current, [id]: value }));

  return (
    <main className="min-h-screen bg-[#f9fafb] px-4 py-10">
      <Card className="mx-auto max-w-xl p-6 sm:p-8">
        {!form ? (
          <p className="text-sm text-muted-foreground">{error || "Loading..."}</p>
        ) : done ? (
          <div className="py-8 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
            <p className="mt-3 text-sm">{form.thanks}</p>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-5">
            <div>
              <h1 className="font-display text-2xl font-semibold text-[#1f2a47]">{form.title}</h1>
              {form.description ? <p className="mt-1 whitespace-pre-wrap text-sm text-slate-500">{form.description}</p> : null}
            </div>
            {form.fields.map((field) => (
              <div key={field.id} className="space-y-1.5">
                {field.type !== "checkbox" ? (
                  <label htmlFor={field.id} className="text-sm font-medium">
                    {field.label}
                    {field.required ? <span className="text-red-500"> *</span> : null}
                  </label>
                ) : null}
                {field.type === "textarea" ? (
                  <Textarea id={field.id} required={field.required} onChange={(e) => set(field.id, e.target.value)} />
                ) : field.type === "select" ? (
                  <select
                    id={field.id}
                    required={field.required}
                    defaultValue=""
                    onChange={(e) => set(field.id, e.target.value)}
                    className="h-10 w-full rounded-xl border border-black/[0.1] bg-white px-3 text-sm"
                  >
                    <option value="" disabled>
                      Choose...
                    </option>
                    {field.options.map((option) => (
                      <option key={option}>{option}</option>
                    ))}
                  </select>
                ) : field.type === "checkbox" ? (
                  <label className="flex items-center gap-2 text-sm">
                    <input id={field.id} type="checkbox" required={field.required} onChange={(e) => set(field.id, e.target.checked)} />
                    {field.label}
                  </label>
                ) : field.type === "rating" ? (
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((score) => (
                      <button key={score} type="button" aria-label={`${score} of 5`} onClick={() => set(field.id, String(score))}>
                        <Star className={cn("h-7 w-7", Number(values[field.id] ?? 0) >= score ? "fill-amber-400 text-amber-400" : "text-slate-300")} />
                      </button>
                    ))}
                  </div>
                ) : (
                  <Input
                    id={field.id}
                    type={field.type === "email" ? "email" : field.type === "number" ? "number" : "text"}
                    step="any"
                    required={field.required}
                    onChange={(e) => set(field.id, e.target.value)}
                  />
                )}
              </div>
            ))}
            <input
              type="text"
              name="website"
              value={trap}
              onChange={(e) => setTrap(e.target.value)}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute -left-[9999px] h-0 w-0"
            />
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <Button type="submit" disabled={busy} className="w-full">
              {busy ? "Sending..." : "Submit"}
            </Button>
          </form>
        )}
      </Card>
    </main>
  );
}
