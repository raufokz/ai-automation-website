import type { Metadata } from "next";
import { SigningPage } from "@/components/sign/signing-page";

export const metadata: Metadata = { title: "Sign a document", robots: { index: false }, referrer: "no-referrer" };

export default async function SignPage(props: { params: Promise<{ token: string }> }) {
  const { token } = await props.params;
  return <SigningPage token={token} />;
}
