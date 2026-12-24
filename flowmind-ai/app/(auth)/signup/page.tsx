import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthForm } from "@/components/auth/auth-form";
import { isDbConfigured } from "@/lib/db/config";

export const metadata: Metadata = {
  title: "Create your workspace",
  description: "Start free with 1,000 credits. No credit card required.",
};

export default function SignupPage() {
  return (
    <Suspense fallback={null}>
      <AuthForm mode="signup" demoMode={!isDbConfigured()} />
    </Suspense>
  );
}
