import type { Metadata } from "next";
import { PublicForm } from "@/components/forms/public-form";

export const metadata: Metadata = { title: "Form", robots: { index: false } };

export default async function FormPage(props: { params: Promise<{ slug: string }> }) {
  const { slug } = await props.params;
  return <PublicForm slug={slug} />;
}
