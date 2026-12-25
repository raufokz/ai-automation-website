import type { Metadata } from "next";
import { StudioView } from "@/components/studio/studio-view";
import { getWorkspaceContext } from "@/lib/workspace";

export const metadata: Metadata = { title: "Studio" };

export default async function StudioPage() {
  const ctx = await getWorkspaceContext();
  return <StudioView demo={ctx.demo} />;
}
