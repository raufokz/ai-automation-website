import type { Metadata } from "next";
import { IntegrationsGrid } from "@/components/integrations/integrations-grid";
import { integrationStatuses } from "@/lib/integration-status";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Integrations" };
export const dynamic = "force-dynamic";

/** Statuses are worked out on the server; no secret ever reaches the browser. */
export default async function IntegrationsPage() {
  const ctx = await getWorkspaceContext();
  return <IntegrationsGrid items={await integrationStatuses(ctx)} />;
}
