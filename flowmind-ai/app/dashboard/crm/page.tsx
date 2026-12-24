import type { Metadata } from "next";
import { CrmBoard } from "@/components/crm/crm-board";
import { getContacts } from "@/lib/data";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "CRM" };

export default async function CrmPage() {
  const ctx = await getWorkspaceContext();
  const contacts = await getContacts(ctx);

  return <CrmBoard initialContacts={contacts} demo={ctx.demo} role={ctx.role} />;
}
