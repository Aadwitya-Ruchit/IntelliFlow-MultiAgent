"use client";

import React, { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/Button";
import { CheckCircleIcon } from "@/components/ui/Icons";
import { classifySignUpResult } from "@/lib/authHelpers.mjs";
import { getSupabaseClient } from "@/lib/supabase";

export default function SignupPage() {
  const router = useRouter();
  const { session, loading, isConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [infoNotice, setInfoNotice] = useState("");
  const [confirmationMessage, setConfirmationMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const submittingRef = useRef(false);

  useEffect(() => {
    if (!loading && session) {
      router.replace("/dashboard");
    }
  }, [loading, session, router]);

  useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSeconds]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || submitting || cooldownSeconds > 0) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Supabase authentication is not configured in this environment.");
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter a valid email address.");
      return;
    }

    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    submittingRef.current = true;
    setError("");
    setInfoNotice("");
    setConfirmationMessage("");
    setSubmitting(true);

    try {
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          emailRedirectTo:
            typeof window !== "undefined" ? `${window.location.origin}/dashboard` : undefined,
        },
      });

      const result = classifySignUpResult({
        data,
        error: signUpError,
        email: trimmedEmail,
      });

      if (result.outcome === "signed_in") {
        router.replace("/dashboard");
        return;
      }

      if (result.outcome === "confirmation_required") {
        setConfirmationMessage(result.message);
        if (result.cooldownSeconds > 0) {
          setCooldownSeconds(result.cooldownSeconds);
        }
        return;
      }

      if (result.outcome === "already_exists") {
        setInfoNotice(result.message);
        return;
      }

      if (result.cooldownSeconds > 0) {
        setCooldownSeconds(result.cooldownSeconds);
      }
      setError(result.message);
    } catch {
      setError("Unable to reach the authentication service. Please try again shortly.");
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

  const isButtonDisabled = submitting || cooldownSeconds > 0;

  return (
    <AuthShell
      eyebrow="Get Started"
      title="Create your account"
      subtitle="Set up your workspace credentials to run multi-agent workflows and review execution artifacts."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-coral hover:text-coral-hover underline underline-offset-4"
            >
              Sign in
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
            <code className="font-mono text-ink">.env.local</code> to register accounts.
          </p>
        </div>
      ) : confirmationMessage ? (
        <div className="rounded-lg border border-emerald/35 bg-emerald-soft p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircleIcon className="w-5 h-5 text-emerald shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Confirm your email address</h2>
              <p className="text-xs text-ink-muted leading-relaxed">{confirmationMessage}</p>
            </div>
          </div>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <Link href="/login">
              <Button variant="primary" size="sm">
                Continue to sign in
              </Button>
            </Link>
            <button
              type="button"
              onClick={() => setConfirmationMessage("")}
              className="text-xs text-ink-muted hover:text-ink underline underline-offset-4 cursor-pointer"
            >
              Use another email
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="signup-email" className="block text-xs font-medium text-ink">
              Email address
            </label>
            <input
              id="signup-email"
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
            id="signup-password"
            label="Password"
            hint="Min. 6 characters"
            autoComplete="new-password"
            required
            minLength={6}
            placeholder="Create a password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <PasswordInput
            id="signup-confirm-password"
            label="Confirm password"
            autoComplete="new-password"
            required
            minLength={6}
            placeholder="Re-enter your password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          {infoNotice && (
            <div
              role="status"
              className="rounded-lg border border-cyan/35 bg-cyan-soft px-3.5 py-2.5 text-xs text-ink space-y-1.5"
            >
              <p>{infoNotice}</p>
              <div className="flex items-center gap-3">
                <Link
                  href="/login"
                  className="font-medium text-cyan hover:opacity-80 underline underline-offset-4"
                >
                  Go to sign in
                </Link>
                <Link
                  href="/forgot-password"
                  className="text-ink-muted hover:text-ink underline underline-offset-4"
                >
                  Forgot password?
                </Link>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-coral-border bg-coral-soft px-3.5 py-2.5 text-xs text-coral space-y-1"
            >
              <p>{error}</p>
              {cooldownSeconds > 0 && (
                <p className="font-mono text-[11px] text-ink-muted">
                  Retry available in {cooldownSeconds}s
                </p>
              )}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={isButtonDisabled}
            className="w-full"
          >
            {submitting
              ? "Creating account…"
              : cooldownSeconds > 0
              ? `Please wait (${cooldownSeconds}s)`
              : "Create account"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
