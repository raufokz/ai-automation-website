import { Database } from "lucide-react";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card } from "@/components/ui/card";

/** Shown in demo mode for features that store data on the server. */
export function NeedsDatabase({ title }: { title: string }) {
  return (
    <div>
      <PageHeader title={title} />
      <Card className="flex items-center gap-3 p-5 text-sm text-slate-600">
        <Database className="h-5 w-5 shrink-0 text-[#187adc]" />
        This feature saves data on the server. Connect a MySQL database to use it.
      </Card>
    </div>
  );
}
