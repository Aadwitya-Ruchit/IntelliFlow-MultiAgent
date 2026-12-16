"use client";

import React, { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/Button";
import { mapAuthError } from "@/lib/authHelpers.mjs";
import { getSupabaseClient } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const { session, loading, isConfigured, authError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submittingRef = useRef(false);

  useEffect(() => {
    if (!loading && session) {
      router.replace("/dashboard");
    }
  }, [loading, session, router]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || submitting) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Supabase authentication is not configured in this environment.");
      return;
    }

    submittingRef.current = true;
    setError("");
    setSubmitting(true);
    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) {
        setError(mapAuthError(signInError, "login").message);
      } else {
        router.replace("/dashboard");
      }
    } catch {
      setError("Sign-in is temporarily unavailable. Try again shortly.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading || session) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas text-ink-muted text-sm">
        {session ? "Opening your workspace…" : "Checking session…"}
      </main>
    );
  }

  return (
    <AuthShell
      eyebrow="Account Access"
      title="Sign in to IntelliFlow"
      subtitle="Access your Chat workspace, five-agent pipeline inspector, and saved workflow artifacts."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            New to IntelliFlow?{" "}
            <Link
              href="/signup"
              className="font-medium text-coral hover:text-coral-hover underline underline-offset-4"
            >
              Create an account
            </Link>
          </span>
          <Link
            href="/"
            className="text-ink-muted hover:text-ink transition-colors"
          >
            Back to overview
          </Link>
        </div>
      }
    >
      {!isConfigured ? (
        <div
          role="alert"
          className="rounded-lg border border-coral-border bg-coral-soft p-4 text-xs text-ink space-y-2"
        >
          <p className="font-semibold text-coral">Supabase authentication is not configured</p>
          <p className="text-ink-muted leading-relaxed">
            Set <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in{" "}
            <code className="font-mono text-ink">.env.local</code> to enable sign-in and protected dashboard routes.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-xs font-medium text-ink">
              Work email
            </label>
            <input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              placeholder="name@organization.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-rule-strong bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-coral focus:outline-none transition-colors"
            />
          </div>

          <PasswordInput
            id="login-password"
            label="Password"
            autoComplete="current-password"
            required
            placeholder="Enter your password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <div className="flex items-center justify-end">
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-cyan hover:opacity-80 transition-opacity"
            >
              Forgot password?
            </Link>
          </div>

          {(error || authError) && (
            <div
              role="alert"
              className="rounded-lg border border-coral-border bg-coral-soft px-3.5 py-2.5 text-xs text-coral"
            >
              {error || authError}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={submitting}
            className="w-full"
          >
            {submitting ? "Signing in…" : "Sign in to workspace"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
