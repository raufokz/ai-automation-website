import type { Metadata } from "next";
import { IntegrationsGrid } from "@/components/integrations/integrations-grid";
import { getIntegrations } from "@/lib/data";
import { INTEGRATION_LIST } from "@/lib/integrations";
import { getWorkspaceContext } from "@/lib/workspace";
import type { IntegrationProvider } from "@/lib/types";

export const metadata: Metadata = { title: "Integrations" };

/**
 * The page resolves environment readiness on the server so the browser only
 * ever receives booleans. Actual secrets remain in the Node process.
 */
export default async function IntegrationsPage() {
  const ctx = await getWorkspaceContext();
  const integrations = await getIntegrations(ctx);

  const envReady = Object.fromEntries(
    INTEGRATION_LIST.map((meta) => [meta.provider, meta.envKeys.every((key) => Boolean(process.env[key]))]),
  ) as Record<IntegrationProvider, boolean>;

  return (
    <IntegrationsGrid
      initialIntegrations={integrations}
      envReady={envReady}
      demo={ctx.demo}
      role={ctx.role}
    />
  );
}
