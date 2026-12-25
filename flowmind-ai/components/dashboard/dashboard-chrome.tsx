"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  Bot,
  BrainCircuit,
  CalendarDays,
  Clapperboard,
  ClipboardList,
  Globe,
  PenLine,
  Table2,
  FileText,
  KanbanSquare,
  MessagesSquare,
  ChevronsUpDown,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Plug,
  Plus,
  Search,
  Settings,
  Sparkles,
  Users,
  Workflow,
  Wrench,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { planFor } from "@/lib/plans";
import type { WorkspaceContext } from "@/lib/types";

export type DashboardCtx = WorkspaceContext;

const sections = [
  {
    title: "Automate",
    items: [
      { label: "Overview", href: "/dashboard", icon: LayoutDashboard },
      { label: "Workflows", href: "/dashboard/workflows", icon: Workflow },
      { label: "AI Agents", href: "/dashboard/agents", icon: BrainCircuit },
      { label: "AI Chat", href: "/dashboard/chat", icon: Sparkles },
    ],
  },
  {
    title: "Customers",
    items: [
      { label: "AI Chatbots", href: "/dashboard/chatbots", icon: Bot },
      { label: "Inbox", href: "/dashboard/inbox", icon: MessagesSquare },
      { label: "CRM", href: "/dashboard/crm", icon: Users },
      { label: "Email", href: "/dashboard/email", icon: Mail },
      { label: "Forms", href: "/dashboard/forms", icon: ClipboardList },
      { label: "Bookings", href: "/dashboard/bookings", icon: CalendarDays },
    ],
  },
  {
    title: "Work",
    items: [
      { label: "Projects", href: "/dashboard/projects", icon: KanbanSquare },
      { label: "Docs", href: "/dashboard/docs", icon: FileText },
      { label: "Tables", href: "/dashboard/tables", icon: Table2 },
      { label: "E-Sign", href: "/dashboard/sign", icon: PenLine },
      { label: "Studio", href: "/dashboard/studio", icon: Clapperboard },
    ],
  },
  {
    title: "Grow and manage",
    items: [
      { label: "Tools Hub", href: "/dashboard/tools", icon: Wrench },
      { label: "Website analytics", href: "/dashboard/web-analytics", icon: Globe },
      { label: "Analytics", href: "/dashboard/analytics", icon: BarChart3 },
      { label: "Integrations", href: "/dashboard/integrations", icon: Plug },
      { label: "Billing", href: "/dashboard/billing", icon: CreditCard },
      { label: "Settings", href: "/dashboard/settings", icon: Settings },
    ],
  },
];
const nav = sections.flatMap((section) => section.items);

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export function DashboardChrome({
  ctx,
  workspaces,
  alerts,
  children,
}: {
  ctx: DashboardCtx;
  workspaces: { id: string; name: string; role: string; invited: boolean }[];
  alerts: { id: string; title: string; detail: string; href: string }[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [localCtx, setLocalCtx] = useState(ctx);

  useEffect(() => {
    setLocalCtx(ctx);
  }, [ctx]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const plan = planFor(localCtx.workspace.planId);
  const creditsLimit = !localCtx.credits.limit || localCtx.credits.limit === 0 ? 1 : localCtx.credits.limit;
  const creditsPct = Math.max(0, Math.min(100, (localCtx.credits.used / creditsLimit) * 100));
  const creditsRemaining = localCtx.credits.remaining ?? Math.max(0, (localCtx.credits.limit ?? 0) - localCtx.credits.used);

  const pageTitle = useMemo(() => {
    const match = nav.find((item) => isActive(pathname, item.href));
    return match?.label ?? "Dashboard";
  }, [pathname]);

  async function switchWorkspace(workspaceId: string) {
    if (workspaceId === localCtx.workspace.id) return;
    setBusy("switch");
    try {
      const res = await fetch("/api/workspaces/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workspaceId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message ?? "Could not switch workspace.");
      // A full load: pages keep their own copy of the previous workspace's data.
      window.location.assign("/dashboard");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not switch workspace.");
    } finally {
      setBusy(null);
    }
  }

  async function createWorkspace() {
    const name = workspaceName.trim();
    if (name.length < 2) {
      toast.error("Workspace name is too short.");
      return;
    }
    setBusy("create");
    try {
      const res = await fetch("/api/workspaces", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.message ?? "Could not create workspace.");
      window.location.assign("/dashboard");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create workspace.");
    } finally {
      setBusy(null);
    }
  }

  async function signOut() {
    setBusy("signout");
    try {
      await fetch("/api/auth/signout", { method: "POST" });
    } finally {
      router.push("/");
      router.refresh();
    }
  }

  function onSearchSubmit(event: React.FormEvent) {
    event.preventDefault();
    const q = query.trim().toLowerCase();
    if (!q) return;
    const target = nav.find((item) => item.label.toLowerCase().includes(q) || item.href.includes(q));
    if (target) {
      router.push(target.href);
      setQuery("");
      return;
    }
    toast.message("No page matched that search.");
  }

  const SidebarContent = ({ mobile = false }: { mobile?: boolean }) => (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-16 items-center border-b border-black/[0.06] px-4", mobile && "pr-12")}>
        <Logo href="/dashboard" subtitle={localCtx.workspace.name} />
      </div>

      <div className="px-3 pt-4">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full items-center gap-2.5 rounded-xl border border-black/[0.07] bg-[#f9fafb] px-3 py-2.5 text-left transition-colors hover:border-[#3f7bf7]/25 hover:bg-[#3f7bf7]/[0.03]">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[linear-gradient(135deg,#187adc,#8383eb)] text-[11px] font-semibold text-white shadow-sm">
                {initials(localCtx.workspace.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-xs font-medium text-[#1f2a47]">{localCtx.workspace.name}</span>
                <span className="block truncate font-mono text-[9px] uppercase tracking-[0.12em] text-slate-500">
                  {plan.name} plan · {localCtx.role}
                </span>
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-slate-400" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-[240px]">
            <DropdownMenuLabel>Workspace</DropdownMenuLabel>
            {(workspaces.length ? workspaces : [{ id: localCtx.workspace.id, name: localCtx.workspace.name, invited: false }]).map(
              (item) => (
                <DropdownMenuItem
                  key={item.id}
                  className="gap-2"
                  disabled={busy === "switch"}
                  onClick={() => switchWorkspace(item.id)}
                >
                  <span className="grid h-6 w-6 place-items-center rounded-md bg-[#3f7bf7]/[0.1] text-[9px] font-semibold text-[#187adc]">
                    {initials(item.name)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">{item.name}</span>
                  {item.invited ? <span className="text-[9px] text-muted-foreground">Invited</span> : null}
                  {item.id === localCtx.workspace.id ? <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" /> : null}
                </DropdownMenuItem>
              ),
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setCreateOpen(true)} className="gap-2">
              <Plus className="h-4 w-4" /> Create workspace
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-4 scrollbar-thin" aria-label="Dashboard">
        {sections.map((section) => (
          <div key={section.title} className="pb-2">
            <p className="px-2 pb-1 pt-2 font-mono text-[9px] font-medium uppercase tracking-[0.18em] text-slate-400">{section.title}</p>
            {section.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "group flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-all duration-200",
                    active
                      ? "bg-[#3f7bf7]/[0.08] text-[#1f2a47] shadow-[inset_0_0_0_1px_rgba(63,123,247,0.12)]"
                      : "text-slate-500 hover:bg-black/[0.03] hover:text-[#1f2a47]",
                  )}
                >
                  <Icon className={cn("h-4 w-4 shrink-0", active ? "text-[#3f7bf7]" : "text-slate-400 group-hover:text-slate-600")} />
                  <span className="flex-1">{item.label}</span>
                </Link>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-black/[0.06] p-3">
        <div className="rounded-2xl border border-black/[0.06] bg-[#f9fafb] p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#1f2a47]">
              <Zap className="h-3.5 w-3.5 text-[#3f7bf7]" />
              Credits
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              {creditsRemaining.toLocaleString()} left
            </span>
          </div>
          <Progress value={creditsPct} className="mt-2 h-1.5" />
          <p className="mt-1.5 font-mono text-[9px] uppercase tracking-[0.08em] text-slate-400">
            {localCtx.credits.used.toLocaleString()} / {(localCtx.credits.limit ?? 0).toLocaleString()} used this month
          </p>
          {creditsPct > 80 && (
            <Button asChild size="sm" variant="outline" className="mt-3 h-8 w-full text-[11px]">
              <Link href="/dashboard/billing">Upgrade plan</Link>
            </Button>
          )}
        </div>

        <div className="mt-3 flex items-center gap-2.5 rounded-xl px-2 py-2">
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[linear-gradient(135deg,#187adc,#8383eb)] text-[10px] font-semibold text-white">
            {initials(localCtx.user.name)}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-[#1f2a47]">{localCtx.user.name}</p>
            <p className="truncate text-[10px] text-slate-500">{localCtx.user.email}</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="rounded-lg p-1.5 text-slate-400 hover:bg-black/[0.04] hover:text-slate-700" aria-label="User menu">
                <Settings className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuLabel className="font-normal">
                <p className="text-xs font-medium text-[#1f2a47]">{localCtx.user.name}</p>
                <p className="truncate text-[10px] text-slate-500">{localCtx.user.email}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/settings">
                  <Settings className="h-4 w-4" /> Settings
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/dashboard/billing">
                  <CreditCard className="h-4 w-4" /> Billing
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut} className="text-red-600 focus:text-red-700">
                <LogOut className="h-4 w-4" /> {busy === "signout" ? "Signing out..." : "Sign out"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#f7f8fa] text-foreground">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] border-r border-black/[0.06] bg-white lg:block">
        <SidebarContent />
      </aside>

      <div className="lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-black/[0.06] bg-white/85 px-4 backdrop-blur-xl sm:px-6">
          <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation">
                <Menu className="h-5 w-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-[280px] p-0">
              <SheetTitle className="sr-only">Navigation</SheetTitle>
              <SidebarContent mobile />
            </SheetContent>
          </Sheet>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-display text-[15px] font-semibold tracking-[-0.02em] text-[#1f2a47]">{pageTitle}</h1>
              {localCtx.demo && (
                <Badge variant="warning" className="hidden sm:inline-flex">
                  Demo mode
                </Badge>
              )}
            </div>
            <p className="hidden truncate font-mono text-[9px] uppercase tracking-[0.12em] text-slate-400 sm:block">
              {localCtx.workspace.name} / {plan.name}
            </p>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <form onSubmit={onSearchSubmit} className="relative hidden md:block">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search pages..."
                className="h-9 w-[220px] bg-[#f9fafb] pl-8 text-xs lg:w-[280px]"
              />
            </form>
            <Button asChild size="sm" className="hidden sm:inline-flex">
              <Link href="/dashboard/workflows?new=1">
                <Sparkles className="h-3.5 w-3.5" /> New workflow
              </Link>
            </Button>
            <ThemeToggle className="h-9 w-9 rounded-xl" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className="relative grid h-9 w-9 place-items-center rounded-xl border border-black/[0.07] bg-white text-slate-500 transition-colors hover:border-[#3f7bf7]/25 hover:text-[#1f2a47]"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {alerts.length ? <span className="absolute right-2 top-2 h-1.5 w-1.5 rounded-full bg-[#3f7bf7]" /> : null}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[280px]">
                <DropdownMenuLabel>Notifications</DropdownMenuLabel>
                {alerts.length ? (
                  alerts.map((alert) => (
                    <DropdownMenuItem key={alert.id} asChild className="flex-col items-start gap-0.5">
                      <Link href={alert.href}>
                        <span className="text-xs font-medium">{alert.title}</span>
                        <span className="line-clamp-2 text-[10px] text-muted-foreground">{alert.detail}</span>
                      </Link>
                    </DropdownMenuItem>
                  ))
                ) : (
                  <p className="px-2 py-3 text-xs text-muted-foreground">You&apos;re all caught up.</p>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className="p-4 sm:p-6">{children}</main>
      </div>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create a workspace</DialogTitle>
            <DialogDescription>Workspaces keep data, billing and team members separate.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="workspace-name">Workspace name</Label>
            <Input
              id="workspace-name"
              value={workspaceName}
              onChange={(e) => setWorkspaceName(e.target.value)}
              placeholder="Acme Growth"
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button onClick={createWorkspace} disabled={busy === "create"}>
              {busy === "create" ? "Creating..." : "Create workspace"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
