"use client";

import { useEffect, useState } from "react";

/**
 * Hydration-safe timestamp.
 *
 * `toLocaleString()` produces different text in the Node server (server locale)
 * and in the browser (user locale), which breaks React hydration on server
 * rendered pages. The first render therefore uses a deterministic UTC label on
 * both sides, then the browser swaps in the visitor's local format after mount.
 */
function utcLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  const iso = date.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

export function LocalTime({ value }: { value: string }) {
  const [label, setLabel] = useState(() => utcLabel(value));

  useEffect(() => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return;
    setLabel(date.toLocaleString());
  }, [value]);

  return <time dateTime={value}>{label}</time>;
}
