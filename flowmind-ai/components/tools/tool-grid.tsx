"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { BUILT_IN_TOOLS } from "@/lib/tools-catalog";
import { cn } from "@/lib/utils";

const CATEGORIES = ["All", ...Array.from(new Set(BUILT_IN_TOOLS.map((tool) => tool.category)))];

/** Every built-in tool. Visitors who are not signed in are sent to sign up. */
export function ToolGrid({ signup = false }: { signup?: boolean }) {
  const [category, setCategory] = useState("All");
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {CATEGORIES.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setCategory(name)}
            className={cn("rounded-full border px-3 py-1 text-xs", category === name ? "border-[#3f7bf7] bg-[#3f7bf7]/10 text-[#187adc]" : "border-black/[0.08] text-slate-500")}
          >
            {name}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BUILT_IN_TOOLS.filter((tool) => category === "All" || tool.category === category).map((tool) => (
          <Link
            key={tool.id}
            href={signup ? "/signup" : tool.href}
            className="group rounded-2xl border border-black/[0.07] bg-white p-4 transition-colors hover:border-[#3f7bf7]/40"
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-semibold text-[#1f2a47]">{tool.name}</p>
              <ArrowUpRight className="h-4 w-4 shrink-0 text-slate-400 group-hover:text-[#187adc]" />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-500">{tool.summary}</p>
          </Link>
        ))}
      </div>
    </div>
  );
}
