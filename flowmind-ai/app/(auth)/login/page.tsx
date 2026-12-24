import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { isDbConfigured } from "@/lib/db/config";

export const metadata: Metadata = {
  title: "Sign in",
  description: "Sign in to AI Automation with a magic link or Google.",
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <AuthForm mode="login" demoMode={!isDbConfigured()} />
    </Suspense>
  );
}
