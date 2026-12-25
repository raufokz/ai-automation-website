import type { Metadata } from "next";
import { SettingsView } from "@/components/settings/settings-view";
import { getMembers } from "@/lib/data";
import { planFor } from "@/lib/plans";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const ctx = await getWorkspaceContext();
  const [members, plan] = [await getMembers(ctx), planFor(ctx.workspace.planId)];

  return (
    <SettingsView
      demo={ctx.demo}
      role={ctx.role}
      user={{ name: ctx.user.name, email: ctx.user.email }}
      workspace={{
        name: ctx.workspace.name,
        slug: ctx.workspace.slug,
        planId: ctx.workspace.planId,
        createdAt: ctx.workspace.createdAt,
      }}
      initialMembers={members}
      planName={plan.name}
      seatLimit={plan.seats}
      googleSignIn={Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)}
    />
  );
}
