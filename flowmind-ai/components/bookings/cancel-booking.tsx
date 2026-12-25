"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface Info {
  title: string;
  name: string;
  status: string;
  startsAt: string;
}

export function CancelBooking({ token }: { token: string }) {
  const [info, setInfo] = useState<Info | null>(null);
  const [message, setMessage] = useState("Loading…");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(`/api/public/book-cancel/${encodeURIComponent(token)}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return setMessage("This booking was not found.");
    setInfo(await response.json());
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  async function cancel() {
    setBusy(true);
    await fetch(`/api/public/book-cancel/${encodeURIComponent(token)}`, { method: "POST" }).catch(() => null);
    await load();
    setBusy(false);
  }

  return (
    <main className="grid min-h-screen place-items-center bg-[#f6f7fb] p-6 text-[#1f2a47]">
      <Card className="w-full max-w-md p-6 text-center">
        {!info ? (
          <p className="text-sm text-slate-500">{message}</p>
        ) : (
          <>
            <h1 className="text-lg font-semibold">{info.title}</h1>
            <p className="mt-2 text-sm text-slate-600">
              {info.name} · {new Date(info.startsAt).toLocaleString()}
            </p>
            {info.status === "confirmed" ? (
              <Button className="mt-5" variant="outline" disabled={busy} onClick={cancel}>
                Cancel this booking
              </Button>
            ) : (
              <p className="mt-5 text-sm font-medium text-red-600">This booking is cancelled.</p>
            )}
          </>
        )}
      </Card>
    </main>
  );
}
