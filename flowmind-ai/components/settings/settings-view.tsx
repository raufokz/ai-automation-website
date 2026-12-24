"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Bell,
  Briefcase,
  Check,
  Crown,
  Download,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/dashboard/page-header";
import { PasswordCard } from "@/components/settings/password-card";
import { deleteDemoItem, DEMO_STORAGE_KEYS, loadDemoCollection, saveDemoItem } from "@/lib/demo-store";
import { cn, formatDate, formatNumber, initials, percent, slugify } from "@/lib/utils";
import type { MemberRole } from "@/lib/types";

interface MemberItem {
  id: string;
  name: string;
  email: string;
  role: MemberRole;
  status: "active" | "invited";
}

interface ApiError {
  message?: string;
  error?: string;
  limit?: number;
}

const WORKSPACE_KEY = "ai-automation.demo.workspace.v1";
const PROFILE_KEY = "ai-automation.demo.profile.v1";

const notificationOptions = [
  {
    key: "workflow_failures",
    title: "Workflow failure alerts",
    description: "Owners are emailed when a webhook, form or scheduled run fails (at most hourly per workflow).",
    icon: AlertTriangle,
  },
  {
    key: "credits",
    title: "Low credit alerts",
    description: "Warn me at 80% usage and again when credits are exhausted.",
    icon: Zap,
  },
  {
    key: "product_updates",
    title: "Product updates",
    description: "New nodes, integrations and AI model upgrades, once a week.",
    icon: Sparkles,
  },
  {
    key: "weekly_digest",
    title: "Weekly performance digest",
    description: "Runs, credits, messages and revenue impact every Monday.",
    icon: Briefcase,
  },
  {
    key: "campaign_reports",
    title: "Campaign delivery reports",
    description: "A summary after each broadcast or sequence finishes.",
    icon: Mail,
  },
  {
    key: "agent_tasks",
    title: "Agent task summaries",
    description: "Review what each AI agent completed and what needs a human.",
    icon: ShieldCheck,
  },
] as const;



const roleLabels: Record<MemberRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
};

export function SettingsView({
  demo,
  role,
  user,
  workspace,
  initialMembers,
  planName,
  seatLimit,
}: {
  demo: boolean;
  role: MemberRole;
  user: { name: string; email: string };
  workspace: { name: string; slug: string; planId: string; createdAt: string };
  initialMembers: MemberItem[];
  planName: string;
  seatLimit: number | null;
}) {
  const router = useRouter();
  const canManage = role !== "member";
  const isOwner = role === "owner";

  const [workspaceName, setWorkspaceName] = useState(workspace.name);
  const [workspaceSlug, setWorkspaceSlug] = useState(workspace.slug);
  const [savingWorkspace, setSavingWorkspace] = useState(false);

  const [profileName, setProfileName] = useState(user.name);
  const [savingProfile, setSavingProfile] = useState(false);

  const [members, setMembers] = useState<MemberItem[]>(initialMembers);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
  const [inviting, setInviting] = useState(false);
  const [busyMember, setBusyMember] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<MemberItem | null>(null);
  const [removing, setRemoving] = useState(false);


  // Hydrate demo edits from localStorage so the page survives navigation.
  useEffect(() => {
    if (!demo) return;
    setMembers(loadDemoCollection(DEMO_STORAGE_KEYS.members, initialMembers));

    try {

      const rawWorkspace = window.localStorage.getItem(WORKSPACE_KEY);
      if (rawWorkspace) {
        const stored = JSON.parse(rawWorkspace) as { name?: string; slug?: string };
        if (stored.name) setWorkspaceName(stored.name);
        if (stored.slug) setWorkspaceSlug(stored.slug);
      }

      const rawProfile = window.localStorage.getItem(PROFILE_KEY);
      if (rawProfile) {
        const stored = JSON.parse(rawProfile) as { name?: string };
        if (stored.name) setProfileName(stored.name);
      }
    } catch {
      // A blocked or corrupt store should never break settings.
    }
  }, [demo, initialMembers]);

  const seatsUsed = members.length;
  const seatsLeft = seatLimit === null ? null : Math.max(0, seatLimit - seatsUsed);
  const activeMembers = members.filter((member) => member.status === "active").length;
  const invitedMembers = members.length - activeMembers;

  const workspaceUrl = useMemo(
    () => `ai-automation-services.io/w/${workspaceSlug || slugify(workspaceName) || "workspace"}`,
    [workspaceName, workspaceSlug],
  );

  async function saveWorkspace() {
    const name = workspaceName.trim();
    const slug = workspaceSlug.trim().toLowerCase();
    if (!name) {
      toast.error("Workspace name is required");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      toast.error("Workspace URL can only use lowercase letters, numbers and hyphens");
      return;
    }
    setSavingWorkspace(true);
    try {
      const response = await fetch("/api/workspace", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, slug }),
      });
      const json: (ApiError & { workspace?: { name: string; slug: string }; demo?: boolean }) | null = await response
        .json()
        .catch(() => null);

      if (!response.ok || !json?.workspace) {
        toast.error(json?.message ?? "Could not save workspace settings.");
        return;
      }

      setWorkspaceName(json.workspace.name);
      setWorkspaceSlug(json.workspace.slug);

      if (demo) {
        window.localStorage.setItem(
          WORKSPACE_KEY,
          JSON.stringify({ name: json.workspace.name, slug: json.workspace.slug }),
        );
        window.dispatchEvent(new CustomEvent("ai-automation:demo-workspace", { detail: json.workspace }));
      }
      toast.success(demo ? "Workspace saved in this demo browser" : "Workspace updated");
      router.refresh();
    } catch {
      toast.error("Could not reach the workspace service.");
    } finally {
      setSavingWorkspace(false);
    }
  }

  async function saveProfile() {
    const name = profileName.trim();
    if (!name) {
      toast.error("Your name is required");
      return;
    }
    setSavingProfile(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      const json: (ApiError & { user?: { name: string }; demo?: boolean }) | null = await response
        .json()
        .catch(() => null);

      if (!response.ok || !json?.user) {
        toast.error(json?.message ?? "Could not update your profile.");
        return;
      }

      setProfileName(json.user.name);
      if (demo) {
        window.localStorage.setItem(PROFILE_KEY, JSON.stringify({ name: json.user.name }));
        window.dispatchEvent(new CustomEvent("ai-automation:demo-profile", { detail: { name: json.user.name } }));
      }
      toast.success(demo ? "Profile saved in this demo browser" : "Profile updated");
      router.refresh();
    } catch {
      toast.error("Could not reach the profile service.");
    } finally {
      setSavingProfile(false);
    }
  }

  async function inviteMember() {
    const email = inviteEmail.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      toast.error("Enter a valid email address");
      return;
    }
    setInviting(true);
    try {
      const response = await fetch("/api/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, role: inviteRole }),
      });
      const json: (ApiError & { member?: MemberItem; demo?: boolean; inviteSent?: boolean; devLink?: string }) | null =
        await response.json().catch(() => null);

      if (!response.ok || !json?.member) {
        toast.error(json?.message ?? "Could not send the invitation.");
        return;
      }

      setMembers((current) => [...current, json.member!]);
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.members, json.member);
      if (json.devLink) {
        // Email delivery is not configured: surface the one-time link so the
        // invite can still be completed during local development.
        toast.success(`Invitation ready for ${email}`, { description: json.devLink, duration: 15000 });
      } else {
        toast.success(
          demo
            ? `Demo invitation recorded for ${email}. Connect MySQL to send real emails.`
            : json.inviteSent
              ? `Invitation sent to ${email}`
              : `${email} was added. No email was sent — they join the next time they sign in.`,
        );
      }
      setInviteOpen(false);
      setInviteEmail("");
      setInviteRole("member");
    } catch {
      toast.error("Could not reach the members service.");
    } finally {
      setInviting(false);
    }
  }

  async function changeRole(member: MemberItem, nextRole: MemberRole) {
    if (member.role === nextRole) return;
    setBusyMember(member.id);
    try {
      const response = await fetch(`/api/members/${member.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const json: (ApiError & { member?: MemberItem; demo?: boolean }) | null = await response.json().catch(() => null);

      if (!response.ok || !json?.member) {
        toast.error(json?.message ?? "Could not change the role.");
        return;
      }

      setMembers((current) => current.map((item) => (item.id === member.id ? { ...item, ...json.member! } : item)));
      if (demo) saveDemoItem(DEMO_STORAGE_KEYS.members, json.member);
      toast.success(`${member.name} is now ${roleLabels[nextRole].toLowerCase()}`);
    } catch {
      toast.error("Could not reach the members service.");
    } finally {
      setBusyMember(null);
    }
  }

  async function removeMember() {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      const response = await fetch(`/api/members/${removeTarget.id}`, { method: "DELETE" });
      const json: (ApiError & { demo?: boolean }) | null = await response.json().catch(() => null);

      if (!response.ok) {
        toast.error(json?.message ?? "Could not remove the member.");
        return;
      }

      setMembers((current) => current.filter((member) => member.id !== removeTarget.id));
      if (demo) deleteDemoItem(DEMO_STORAGE_KEYS.members, removeTarget.id);
      toast.success(`${removeTarget.name} was removed from the workspace`);
      setRemoveTarget(null);
    } catch {
      toast.error("Could not reach the members service.");
    } finally {
      setRemoving(false);
    }
  }


  function exportSettings() {
    const payload = {
      exportedAt: new Date().toISOString(),
      workspace: { name: workspaceName, slug: workspaceSlug, plan: planName },
      profile: { name: profileName, email: user.email },
      members: members.map(({ name, email, role: memberRole, status }) => ({
        name,
        email,
        role: memberRole,
        status,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ai-automation-${workspaceSlug || "workspace"}-settings.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Settings exported as JSON");
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="Settings"
        description="Manage your workspace, profile, teammates and notification preferences."
        actions={
          <Badge variant="violet" className="gap-1">
            <Crown className="h-3 w-3" /> {planName} plan
          </Badge>
        }
      />

      {demo && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-amber-400/15 bg-amber-500/[0.05] px-4 py-2.5 text-[11px] text-amber-700/80">
          <Sparkles className="h-3.5 w-3.5" />
          Demo workspace: changes are saved in this browser. Connect MySQL to persist them for your team.
        </div>
      )}

      <Tabs defaultValue="workspace" className="w-full">
        <TabsList className="h-auto w-full flex-wrap justify-start gap-1 p-1 sm:w-auto">
          <TabsTrigger value="workspace">
            <Settings /> Workspace
          </TabsTrigger>
          <TabsTrigger value="profile">
            <KeyRound /> Profile
          </TabsTrigger>
          <TabsTrigger value="members">
            <Users /> Members
          </TabsTrigger>
          <TabsTrigger value="notifications">
            <Bell /> Notifications
          </TabsTrigger>
        </TabsList>

        {/* ---------------------------------------------------------- */}
        {/* Workspace                                                   */}
        {/* ---------------------------------------------------------- */}
        <TabsContent value="workspace" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Workspace details</CardTitle>
              <CardDescription>
                This name appears in the sidebar, invitations and every workspace email.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="workspace-name">Workspace name</Label>
                  <Input
                    id="workspace-name"
                    value={workspaceName}
                    onChange={(event) => setWorkspaceName(event.target.value)}
                    maxLength={120}
                    disabled={!canManage}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="workspace-slug">Workspace URL</Label>
                  <Input
                    id="workspace-slug"
                    value={workspaceSlug}
                    onChange={(event) => setWorkspaceSlug(slugify(event.target.value))}
                    maxLength={64}
                    disabled={!canManage}
                  />
                  <p className="text-[10px] text-muted-foreground">{workspaceUrl}</p>
                </div>
              </div>

              <div className="grid gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 sm:grid-cols-3">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Plan</p>
                  <p className="mt-1 text-xs font-medium capitalize">{planName}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Created</p>
                  <p className="mt-1 text-xs font-medium">{formatDate(workspace.createdAt)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Workspace ID</p>
                  <p className="mt-1 truncate font-mono text-[10px] text-muted-foreground">{workspace.slug}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {!canManage ? (
                  <p className="text-[11px] text-muted-foreground">
                    Only owners and admins can edit the workspace.
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground">
                    Changing the URL does not break existing API callback links.
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <Button variant="outline" size="sm" onClick={exportSettings}>
                    <Download className="h-3.5 w-3.5" /> Export data
                  </Button>
                  <Button size="sm" onClick={saveWorkspace} disabled={!canManage || savingWorkspace}>
                    {savingWorkspace ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                    Save changes
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Workspace plan</CardTitle>
              <CardDescription>Your plan controls credits, active workflows, agents and seats.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl border border-[#3f7bf7]/20 bg-gradient-to-br from-[#3f7bf7]/12 to-[#8383eb]/[0.06] text-[#187adc]">
                  <Crown className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-semibold">{planName}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {seatLimit === null ? "Unlimited seats" : `${seatLimit} seats included`} · billed monthly
                  </p>
                </div>
              </div>
              <Button asChild size="sm">
                <a href="/dashboard/billing">Manage plan</a>
              </Button>
            </CardContent>
          </Card>

          <Card className="border-red-400/15">
            <CardHeader>
              <CardTitle className="text-red-200">Danger zone</CardTitle>
              <CardDescription>
                Deleting a workspace removes workflows, chatbots, campaigns, agents and credit history.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-md text-[11px] leading-relaxed text-muted-foreground">
                {isOwner
                  ? "For safety, workspace deletion is confirmed by support so an accidental click cannot destroy your data."
                  : "Only the workspace owner can request deletion."}
              </p>
              <Button
                variant="outline"
                size="sm"
                className="border-red-400/20 text-red-300 hover:border-red-400/40 hover:bg-red-500/10"
                disabled={!isOwner}
                onClick={() => toast.info("Contact support to schedule workspace deletion. No data was changed.")}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete workspace
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------- */}
        {/* Profile                                                     */}
        {/* ---------------------------------------------------------- */}
        <TabsContent value="profile" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Your profile</CardTitle>
              <CardDescription>How you appear to teammates in activity.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-4">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500/40 to-violet-500/20 text-lg font-semibold text-[#1f2a47]">
                  {initials(profileName || user.name)}
                </span>
                <div>
                  <p className="text-sm font-semibold">{profileName || user.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {roleLabels[role]} · {user.email}
                  </p>
                </div>
              </div>

              <Separator />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="profile-name">Full name</Label>
                  <Input
                    id="profile-name"
                    value={profileName}
                    onChange={(event) => setProfileName(event.target.value)}
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="profile-email">Email address</Label>
                  <Input id="profile-email" value={user.email} disabled readOnly />
                  <p className="text-[10px] text-muted-foreground">
                    {demo
                      ? "Email changes require a connected database."
                      : "Contact support to change your sign-in email."}
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <Button size="sm" onClick={saveProfile} disabled={savingProfile}>
                  {savingProfile ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  Save profile
                </Button>
              </div>
            </CardContent>
          </Card>

          <PasswordCard demo={demo} />

          <Card>
            <CardHeader>
              <CardTitle>Security</CardTitle>
              <CardDescription>Authentication and session controls.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {[
                {
                  label: "Magic link sign-in",
                  detail: demo ? "Available once MySQL is connected." : "Enabled for your account.",
                  ready: !demo,
                },
                {
                  label: "Google OAuth",
                  detail: demo ? "Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET." : "Set up in Google Cloud Console.",
                  ready: false,
                },
                {
                  label: "Two-factor authentication",
                  detail: "Use your identity provider's MFA policy for now.",
                  ready: false,
                },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] px-3 py-2.5"
                >
                  <div>
                    <p className="text-xs font-medium">{item.label}</p>
                    <p className="text-[10px] text-muted-foreground">{item.detail}</p>
                  </div>
                  <Badge variant={item.ready ? "success" : "secondary"} className="text-[9px]">
                    {item.ready ? "Active" : "Setup"}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------- */}
        {/* Members                                                     */}
        {/* ---------------------------------------------------------- */}
        <TabsContent value="members" className="space-y-4" id="members">
          <Card>
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Team members</CardTitle>
                <CardDescription>
                  Owners and admins manage billing, integrations and the team. Members build and run automations.
                </CardDescription>
              </div>
              <Button size="sm" onClick={() => setInviteOpen(true)} disabled={!canManage}>
                <UserPlus className="h-3.5 w-3.5" /> Invite
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">Seats used</span>
                  <span className="font-medium">
                    {seatsUsed}
                    <span className="text-muted-foreground"> / {seatLimit === null ? "∞" : seatLimit}</span>
                  </span>
                </div>
                <Progress value={seatLimit === null ? 22 : percent(seatsUsed, seatLimit)} className="mt-2 h-1.5" />
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  {seatLimit === null
                    ? "Unlimited seats on your plan."
                    : `${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} left · ${activeMembers} active · ${invitedMembers} invited`}
                </p>
              </div>

              <div className="space-y-1">
                {members.map((member) => {
                  const isOwnerRow = member.role === "owner";
                  const isSelf = member.email.toLowerCase() === user.email.toLowerCase();
                  const roleOptions: MemberRole[] = isOwner ? ["owner", "admin", "member"] : ["admin", "member"];
                  return (
                    <div
                      key={member.id}
                      className="flex flex-col gap-3 rounded-xl border border-black/[0.06] bg-[#fbfbfc] p-3 sm:flex-row sm:items-center"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-500/30 to-violet-500/15 text-[10px] font-semibold text-[#187adc]">
                        {initials(member.name || member.email)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-xs font-medium">{member.name || member.email}</p>
                          {isSelf ? <Badge variant="secondary" className="text-[8px]">You</Badge> : null}
                          {member.status === "invited" ? (
                            <Badge variant="warning" className="text-[8px]">Invited</Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-[10px] text-muted-foreground">{member.email}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        {canManage && !isOwnerRow ? (
                          <Select
                            value={member.role}
                            onValueChange={(value) => changeRole(member, value as MemberRole)}
                            disabled={busyMember === member.id}
                          >
                            <SelectTrigger className="h-8 w-28 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {roleOptions.map((option) => (
                                <SelectItem key={option} value={option} className="text-xs">
                                  {roleLabels[option]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge variant={isOwnerRow ? "violet" : "secondary"} className="text-[9px]">
                            {isOwnerRow ? <Crown className="h-2.5 w-2.5" /> : null}
                            {roleLabels[member.role]}
                          </Badge>
                        )}

                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-red-300"
                          disabled={!canManage || isOwnerRow || busyMember === member.id}
                          onClick={() => setRemoveTarget(member)}
                          aria-label={`Remove ${member.name}`}
                        >
                          {busyMember === member.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!canManage ? (
                <p className="text-[11px] text-muted-foreground">
                  You&apos;re a member on this workspace. Owners and admins manage invitations and roles.
                </p>
              ) : null}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Roles & permissions</CardTitle>
              <CardDescription>What each role can do across the workspace.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-2 sm:grid-cols-3">
              {(
                [
                  {
                    role: "owner" as const,
                    description: "Everything, including billing, ownership transfer and workspace deletion.",
                  },
                  {
                    role: "admin" as const,
                    description: "Build, run, invite teammates, manage integrations and change the plan.",
                  },
                  {
                    role: "member" as const,
                    description: "Build workflows, chat with bots, run agents and work the CRM. No billing access.",
                  },
                ]
              ).map((item) => (
                <div
                  key={item.role}
                  className={cn(
                    "rounded-xl border p-3",
                    role === item.role
                      ? "border-[#3f7bf7]/25 bg-[#3f7bf7]/[0.05]"
                      : "border-black/[0.06] bg-[#fbfbfc]",
                  )}
                >
                  <p className="flex items-center gap-1.5 text-xs font-semibold capitalize">
                    {item.role === "owner" ? <Crown className="h-3 w-3 text-[#5f5fd0]" /> : null}
                    {item.role}
                    {role === item.role ? <Badge variant="success" className="ml-auto text-[8px]">You</Badge> : null}
                  </p>
                  <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">{item.description}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------------- */}
        {/* Notifications                                               */}
        {/* ---------------------------------------------------------- */}
        <TabsContent value="notifications" className="space-y-4">
          <Card>
            <CardHeader className="flex-row items-start justify-between space-y-0">
              <div>
                <CardTitle>Email notifications</CardTitle>
                <CardDescription>
                  What AI Automation sends to {user.email}. Delivery needs a configured email provider.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="space-y-1">
              {notificationOptions.map((option) => (
                <div
                  key={option.key}
                  className="flex items-start gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-[#fbfbfc]"
                >
                  <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-black/[0.08] bg-[#f9fafb]">
                    <option.icon className="h-3.5 w-3.5 text-[#187adc]" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium">{option.title}</p>
                    <p className="text-[10px] leading-relaxed text-muted-foreground">{option.description}</p>
                  </div>
                  <Badge variant={option.key === "workflow_failures" ? "success" : "secondary"} className="shrink-0 text-[9px]">
                    {option.key === "workflow_failures" ? "On for owners" : "Coming soon"}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>In-app alerts</CardTitle>
              <CardDescription>The bell menu always shows workflow failures and credit warnings.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#fbfbfc] px-3 py-2.5">
                <div>
                  <p className="text-xs font-medium">Failure alerts</p>
                  <p className="text-[10px] text-muted-foreground">A failed run is always surfaced in the header bell.</p>
                </div>
                <Badge variant="success" className="text-[9px]">Always on</Badge>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-black/[0.06] bg-[#fbfbfc] px-3 py-2.5">
                <div>
                  <p className="text-xs font-medium">Credit threshold</p>
                  <p className="text-[10px] text-muted-foreground">Shown when remaining credits fall below 20%.</p>
                </div>
                <Badge variant="success" className="text-[9px]">Always on</Badge>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Invite dialog */}
      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) {
            setInviteEmail("");
            setInviteRole("member");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite a teammate</DialogTitle>
            <DialogDescription>
              They&apos;ll get an email invitation. Seat limits come from your {planName} plan.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email address</Label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(event) => setInviteEmail(event.target.value)}
                placeholder="teammate@company.com"
                maxLength={200}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as "admin" | "member")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Member — build and run</SelectItem>
                  <SelectItem value="admin">Admin — manage workspace</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-xl border border-black/[0.06] bg-[#fbfbfc] px-3 py-2 text-[10px] text-muted-foreground">
              {seatLimit === null
                ? "Unlimited seats on your plan."
                : `${seatsLeft} seat${seatsLeft === 1 ? "" : "s"} remaining on ${planName}.`}
              {demo ? " Demo mode records the invitation locally instead of sending email." : ""}
            </div>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setInviteOpen(false)} disabled={inviting}>
              Cancel
            </Button>
            <Button onClick={inviteMember} disabled={inviting}>
              {inviting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              Send invitation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Remove member dialog */}
      <Dialog open={removeTarget !== null} onOpenChange={(open) => !open && setRemoveTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removeTarget?.name || removeTarget?.email}?</DialogTitle>
            <DialogDescription>
              They will lose access to this workspace immediately. Their personal account is not deleted.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRemoveTarget(null)} disabled={removing}>
              Keep member
            </Button>
            <Button variant="destructive" onClick={removeMember} disabled={removing}>
              {removing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              Remove member
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
