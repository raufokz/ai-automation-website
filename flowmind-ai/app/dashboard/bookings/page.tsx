import type { Metadata } from "next";
import { BookingsView } from "@/components/bookings/bookings-view";
import { NeedsDatabase } from "@/components/dashboard/needs-database";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Bookings" };

export default async function BookingsPage() {
  const ctx = await getWorkspaceContext();
  if (ctx.demo) return <NeedsDatabase title="Bookings" />;
  return <BookingsView role={ctx.role} />;
}
