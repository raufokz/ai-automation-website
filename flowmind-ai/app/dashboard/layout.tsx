import type { Metadata } from "next";
import { DashboardChrome } from "@/components/dashboard/dashboard-chrome";
import { getAlerts } from "@/lib/alerts";
import { getWorkspaceContext, listWorkspaces } from "@/lib/workspace";

export const metadata: Metadata = {
  title: "Dashboard",
  robots: { index: false, follow: false },
};

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getWorkspaceContext();
  const workspaces = ctx.demo ? [] : await listWorkspaces(ctx.user.id);
  const alerts = await getAlerts(ctx);
  return (
    <DashboardChrome ctx={ctx} workspaces={workspaces} alerts={alerts}>
      {children}
    </DashboardChrome>
  );
}
