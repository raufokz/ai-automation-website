"use client";

import { useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  Cpu,
  ExternalLink,
  Github,
  Layers,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EXTERNAL_TOOLS, type ExternalTool } from "@/lib/tools-catalog";
import { cn } from "@/lib/utils";

const CATEGORY_TONE: Record<string, "default" | "violet" | "success" | "warning" | "secondary"> = {
  "AI media": "violet",
  Voice: "violet",
  SEO: "success",
  Email: "success",
  Productivity: "secondary",
  "Project management": "secondary",
  Scheduling: "default",
  "Support chat": "warning",
  "Screen recording": "warning",
  Automation: "default",
  "AI agents": "violet",
  Analytics: "success",
  CRM: "secondary",
  Forms: "warning",
  Docs: "secondary",
};

function SetupBlock({ tool }: { tool: ExternalTool }) {
  const [copied, setCopied] = useState(false);
  const command = tool.commands.join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      setTimeout(() => setCopied(false), 1_600);
    } catch {
      // Clipboard access can be blocked; the commands remain selectable.
    }
  }

  return (
    <details className="group mt-3 rounded-xl border border-black/[0.06] bg-white/70">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-[11px] font-medium text-muted-foreground transition-colors hover:text-[#1f2a47]">
        <span className="flex items-center gap-1.5">
          <Terminal className="h-3.5 w-3.5 text-[#187adc]" /> Setup commands
        </span>
        <ChevronDown className="h-3.5 w-3.5 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-black/[0.06] p-3">
        <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-[#0f1728] p-2.5 text-[10.5px] leading-relaxed text-emerald-200/90">
          {command}
        </pre>
        <div className="mt-2 flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" onClick={copy}>
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Terminal className="h-3.5 w-3.5" />}
            {copied ? "Copied" : "Copy commands"}
          </Button>
          {tool.docker ? (
            <code className="truncate rounded-md border border-black/[0.08] bg-[#f7f8fa] px-2 py-1 text-[10px] text-muted-foreground">
              docker: {tool.docker}
            </code>
          ) : null}
        </div>
        <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground">{tool.connectNote}</p>
      </div>
    </details>
  );
}

function ToolCard({ tool }: { tool: ExternalTool }) {
  return (
    <Card className="flex flex-col transition-colors hover:border-white/[0.14]">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-black/[0.08] bg-[#f7f8fa]">
              <Layers className="h-4 w-4 text-[#187adc]" />
            </span>
            <div>
              <CardTitle>{tool.name}</CardTitle>
              <CardDescription className="mt-0.5 font-mono text-[10px]">{tool.repo}</CardDescription>
            </div>
          </div>
          <Badge variant={CATEGORY_TONE[tool.category] ?? "secondary"}>{tool.category}</Badge>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{tool.summary}</p>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">
        <div className="space-y-2">
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Best for</p>
            <p className="mt-0.5 text-[11px] text-foreground/80">{tool.useCase}</p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Needs</p>
            <div className="mt-1 flex flex-wrap gap-1">
              {tool.requirements.map((requirement) => (
                <span
                  key={requirement}
                  className="inline-flex items-center gap-1 rounded-md border border-black/[0.07] bg-[#f9fafb] px-1.5 py-0.5 text-[10px] text-muted-foreground"
                >
                  <Cpu className="h-2.5 w-2.5" /> {requirement}
                </span>
              ))}
            </div>
          </div>
        </div>

        <SetupBlock tool={tool} />

        {tool.nativeAlternative ? (
          <p className="mt-3 rounded-lg border border-emerald-400/15 bg-emerald-500/[0.05] px-2.5 py-2 text-[10.5px] text-emerald-200/90">
            Native option: {tool.nativeAlternative}
          </p>
        ) : null}

        <div className="mt-3 flex flex-wrap gap-2 pt-1">
          <Button asChild size="sm" variant="outline">
            <a href={tool.href} target="_blank" rel="noreferrer noopener">
              <Github className="h-3.5 w-3.5" /> Repository
            </a>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <a href={tool.docsUrl} target="_blank" rel="noreferrer noopener">
              <BookOpen className="h-3.5 w-3.5" /> Docs <ExternalLink className="h-3 w-3" />
            </a>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function RepoGrid() {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(EXTERNAL_TOOLS.map((tool) => tool.category)))],
    [],
  );

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return EXTERNAL_TOOLS.filter((tool) => {
      const matchesCategory = category === "All" || tool.category === category;
      const matchesQuery =
        !needle ||
        tool.name.toLowerCase().includes(needle) ||
        tool.repo.toLowerCase().includes(needle) ||
        tool.summary.toLowerCase().includes(needle) ||
        tool.useCase.toLowerCase().includes(needle);
      return matchesCategory && matchesQuery;
    });
  }, [category, query]);

  return (
    <div className="space-y-4">
      <Card className="border-[#3f7bf7]/15 bg-indigo-500/[0.04]">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-muted-foreground">
            <p className="font-medium text-foreground">These are full self-hosted apps, not libraries.</p>
            <p className="mt-0.5">
              Run them with Docker on your machine or VPS, then use the setup steps and links below. The
              native SEO and Email tools above need no extra server.
            </p>
          </div>
          <Badge variant="violet">{EXTERNAL_TOOLS.length} repos</Badge>
        </CardContent>
      </Card>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search repos, categories or use cases…"
          className="sm:max-w-xs"
        />
        <div className="flex flex-wrap gap-1.5">
          {categories.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setCategory(item)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                category === item
                  ? "border-[#3f7bf7]/30 bg-[#3f7bf7]/[0.1] text-[#187adc]"
                  : "border-black/[0.07] bg-[#f9fafb] text-muted-foreground hover:bg-black/[0.04] hover:text-[#1f2a47]",
              )}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="p-8 text-center text-xs text-muted-foreground">
            No repos match that filter.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {filtered.map((tool) => (
            <ToolCard key={tool.id} tool={tool} />
          ))}
        </div>
      )}
    </div>
  );
}
