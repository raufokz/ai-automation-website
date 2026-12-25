import Link from "next/link";
import { BrainCircuit, CreditCard, Globe, Mail, MessageSquare, Phone, Send, Table2 } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { IntegrationStatus } from "@/lib/integration-status";

const ICONS: Record<string, typeof Mail> = {
  ai: BrainCircuit,
  email: Mail,
  widget: Globe,
  telegram: Send,
  sheets: Table2,
  slack: MessageSquare,
  stripe: CreditCard,
  whatsapp: Phone,
};

const BADGES = {
  working: ["success", "Working"],
  setup: ["warning", "Needs setup"],
  unavailable: ["outline", "Not available"],
} as const;

export function IntegrationsGrid({ items }: { items: IntegrationStatus[] }) {
  const working = items.filter((item) => item.state === "working").length;
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="Integrations"
        description={`${working} of ${items.filter((item) => item.state !== "unavailable").length} are working now. Server keys stay on the server.`}
      />
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {items.map((item) => {
          const Icon = ICONS[item.id] ?? Globe;
          const [variant, label] = BADGES[item.state];
          return (
            <Card key={item.id} className="flex flex-col p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-black/[0.07] bg-[#f9fafb]">
                  <Icon className="h-5 w-5 text-[#187adc]" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{item.name}</p>
                  <p className="text-[10px] text-muted-foreground">{item.category}</p>
                </div>
                <Badge variant={variant} className="shrink-0 text-[9px]">
                  {label}
                </Badge>
              </div>
              <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{item.description}</p>
              <p className="mt-2 text-xs font-medium text-[#1f2a47]">{item.detail}</p>
              {item.state !== "working" ? <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">{item.help}</p> : null}
              {item.href ? (
                <div className="mt-auto pt-3">
                  <Button asChild size="sm" variant="outline">
                    <Link href={item.href}>{item.action}</Link>
                  </Button>
                </div>
              ) : null}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
