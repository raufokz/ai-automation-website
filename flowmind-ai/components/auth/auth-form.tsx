"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/brand/logo";

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden>
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.1a6.6 6.6 0 0 1 0-4.2V7.06H2.18a11 11 0 0 0 0 9.88l3.66-2.84Z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15A11 11 0 0 0 2.18 7.06l3.66 2.84C6.71 7.3 9.14 5.38 12 5.38Z"
        fill="#EA4335"
      />
    </svg>
  );
}

type Method = "password" | "magic";

export function AuthForm({ mode, demoMode }: { mode: "login" | "signup"; demoMode: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/dashboard";
  const plan = searchParams.get("plan");
  const queryError = searchParams.get("error");

  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [method, setMethod] = useState<Method>("password");
  const [loading, setLoading] = useState<"submit" | "google" | null>(null);
  const [sent, setSent] = useState(false);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(queryError);

  const isSignup = mode === "signup";

  useEffect(() => {
    if (queryError) toast.error(queryError);
  }, [queryError]);

  function enterDemo() {
    toast.success("Demo mode", {
      description: "No database is configured yet — you're exploring with seeded data.",
    });
    router.push("/dashboard");
  }

  async function handlePassword(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
      setFormError("Enter a valid email address.");
      return;
    }
    if (isSignup && password.length < 8) {
      setFormError("Use at least 8 characters for your password.");
      return;
    }
    if (!isSignup && password.length === 0) {
      setFormError("Enter your password.");
      return;
    }

    setLoading("submit");
    try {
      const response = await fetch(isSignup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(isSignup ? { name: name.trim(), email, password, next } : { email, password, next }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) {
        setFormError(json?.message ?? "Something went wrong. Please try again.");
        return;
      }
      toast.success(isSignup ? "Workspace ready" : "Welcome back");
      router.push(json?.redirect ?? next);
      router.refresh();
    } catch {
      setFormError("Could not reach the server. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  async function handleMagicLink(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);

    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email)) {
      setFormError("Enter a valid email address.");
      return;
    }

    setLoading("submit");
    try {
      const response = await fetch("/api/auth/magic-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, next }),
      });
      const json = await response.json().catch(() => null);
      if (!response.ok) {
        setFormError(json?.message ?? "Could not send the sign-in link.");
        return;
      }
      setDevLink(json?.devLink ?? null);
      setSent(true);
    } catch {
      setFormError("Could not reach the server. Please try again.");
    } finally {
      setLoading(null);
    }
  }

  function handleGoogle() {
    window.location.href = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
  }

  return (
    <div className="w-full max-w-md">
      <div className="mb-6 flex items-center justify-between lg:hidden">
        <Logo />
        <Link href="/" className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-500 hover:text-[#1f2a47]">
          ← Back home
        </Link>
      </div>

      <div className="rounded-[28px] border border-black/[0.07] bg-white p-6 shadow-[0_2px_6px_rgba(16,24,40,0.04),0_40px_90px_-50px_rgba(16,24,40,0.35)] sm:p-8">
        <div className="mb-7 hidden lg:block">
          <Logo />
        </div>

        {sent ? (
          <div className="py-4 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-[#22c55e]/20 bg-[#22c55e]/[0.08]">
              <Mail className="h-6 w-6 text-[#149447]" />
            </div>
            <h1 className="mt-5 font-display text-2xl font-medium tracking-[-0.03em] text-[#1f2a47]">Check your inbox</h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-500">
              We sent a secure sign-in link to <span className="font-medium text-[#1f2a47]">{email}</span>. It expires in
              15 minutes.
            </p>
            {devLink && (
              <div className="mt-4 rounded-xl border border-[#3f7bf7]/20 bg-[#3f7bf7]/[0.05] p-3 text-left text-[11px] leading-relaxed text-slate-600">
                <p className="font-medium text-[#1f2a47]">Email delivery is not configured</p>
                <p className="mt-0.5 text-slate-500">For local development, open your one-time link directly:</p>
                <Link href={devLink} className="mt-2 block break-all font-medium text-[#187adc] hover:underline">
                  {devLink}
                </Link>
              </div>
            )}
            <div className="mt-5 rounded-xl border border-black/[0.06] bg-[#f9fafb] p-3 text-left text-[11px] text-slate-500">
              <p className="flex items-center gap-1.5 font-medium text-[#1f2a47]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#149447]" /> Tips
              </p>
              <ul className="mt-1.5 space-y-1">
                <li>• Open the link on this device for the smoothest sign-in.</li>
                <li>• Check spam if it doesn&apos;t arrive within a minute.</li>
                <li>• The link can only be used once.</li>
              </ul>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-5"
              onClick={() => {
                setSent(false);
                setDevLink(null);
              }}
            >
              Use a different email
            </Button>
          </div>
        ) : (
          <>
            <div className="mb-6">
              <div className="braid-kicker mb-4">
                <Sparkles className="h-3 w-3" />
                {isSignup ? "1,000 free credits" : "Welcome back"}
              </div>
              <h1 className="font-display text-[30px] font-medium leading-[1.05] tracking-[-0.04em] text-[#1f2a47] sm:text-[34px]">
                {isSignup ? "Create your workspace" : "Sign in to AI Automation"}
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-500">
                {isSignup
                  ? "Start automating in minutes. No credit card required."
                  : "Sign in with your password, a magic link, or Google."}
              </p>
            </div>

            {demoMode ? (
              <>
                <div className="mb-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-800">
                  <p className="font-medium">Demo mode</p>
                  <p className="mt-0.5 text-amber-700">
                    No database is configured. Explore the full dashboard with seeded data, or add your MySQL
                    credentials to <code className="font-mono">.env.local</code> to enable real accounts.
                  </p>
                </div>
                <Button className="w-full group" onClick={enterDemo}>
                  Explore demo workspace <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                </Button>
              </>
            ) : (
              <>
                {formError && (
                  <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-[11px] leading-relaxed text-red-700">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{formError}</span>
                  </div>
                )}

                <form onSubmit={method === "magic" ? handleMagicLink : handlePassword} className="space-y-3.5">
                  {isSignup && method === "password" && (
                    <div className="space-y-1.5">
                      <Label htmlFor="name">Full name</Label>
                      <Input
                        id="name"
                        placeholder="Maya Chen"
                        value={name}
                        onChange={(event) => setName(event.target.value)}
                        autoComplete="name"
                        required
                      />
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <Label htmlFor="email">Work email</Label>
                    <Input
                      id="email"
                      type="email"
                      placeholder="you@company.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      autoComplete="email"
                      required
                    />
                  </div>

                  {method === "password" && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="password">Password</Label>
                        {!isSignup && (
                          <button
                            type="button"
                            className="font-mono text-[9px] uppercase tracking-[0.1em] text-[#187adc] hover:text-[#1f2a47]"
                            onClick={() => setMethod("magic")}
                          >
                            Forgot password?
                          </button>
                        )}
                      </div>
                      <Input
                        id="password"
                        type="password"
                        placeholder={isSignup ? "At least 8 characters" : "Your password"}
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        autoComplete={isSignup ? "new-password" : "current-password"}
                        required
                      />
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={loading !== null}>
                    {loading === "submit" ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : method === "magic" ? (
                      <Mail className="h-4 w-4" />
                    ) : (
                      <KeyRound className="h-4 w-4" />
                    )}
                    {method === "magic" ? "Send magic link" : isSignup ? "Create account" : "Sign in"}
                  </Button>
                </form>

                <button
                  type="button"
                  onClick={() => {
                    setMethod((current) => (current === "magic" ? "password" : "magic"));
                    setFormError(null);
                  }}
                  className="mt-3 w-full text-center font-mono text-[10px] uppercase tracking-[0.1em] text-slate-500 hover:text-[#1f2a47]"
                >
                  {method === "magic" ? "Use a password instead" : "Email me a magic link instead"}
                </button>

                <div className="my-5 flex items-center gap-3">
                  <span className="h-px flex-1 bg-black/[0.08]" />
                  <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-slate-400">or</span>
                  <span className="h-px flex-1 bg-black/[0.08]" />
                </div>

                <Button variant="outline" className="w-full" onClick={handleGoogle} disabled={loading !== null}>
                  {loading === "google" ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
                  Continue with Google
                </Button>
              </>
            )}

            <div className="mt-6 flex items-start gap-2 rounded-xl border border-black/[0.06] bg-[#f9fafb] p-3 text-[10px] leading-relaxed text-slate-500">
              <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3f7bf7]" />
              <span>
                Sessions are protected by HttpOnly cookies. By continuing you agree to our{" "}
                <Link href="/terms" className="text-[#187adc] hover:underline">
                  Terms
                </Link>{" "}
                and{" "}
                <Link href="/privacy" className="text-[#187adc] hover:underline">
                  Privacy Policy
                </Link>
                .
              </span>
            </div>

            <p className="mt-5 text-center text-xs text-slate-500">
              {isSignup ? "Already have an account?" : "New to AI Automation?"}{" "}
              <Link
                href={isSignup ? "/login" : `/signup${plan ? `?plan=${plan}` : ""}`}
                className="font-medium text-[#187adc] hover:text-[#1f2a47]"
              >
                {isSignup ? "Sign in" : "Create a workspace"}
              </Link>
            </p>
          </>
        )}
      </div>

      <p className="mt-5 text-center">
        <Link href="/" className="font-mono text-[10px] uppercase tracking-[0.14em] text-slate-400 hover:text-[#1f2a47]">
          ← Back to ai-automation-services.io
        </Link>
      </p>
    </div>
  );
}
