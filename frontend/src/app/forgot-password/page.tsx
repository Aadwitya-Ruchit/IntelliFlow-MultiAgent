"use client";

import React, { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { Button } from "@/components/ui/Button";
import { CheckCircleIcon } from "@/components/ui/Icons";
import { mapAuthError } from "@/lib/authHelpers.mjs";
import { getSupabaseClient } from "@/lib/supabase";

export default function ForgotPasswordPage() {
  const { isConfigured } = useAuth();
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);

  const submittingRef = useRef(false);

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

    submittingRef.current = true;
    setError("");
    setSubmitting(true);

    try {
      const redirectTo =
        typeof window !== "undefined" ? `${window.location.origin}/reset-password` : undefined;
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo,
      });

      if (resetError) {
        const mapped = mapAuthError(resetError, "forgot_password");
        if (mapped.cooldownSeconds > 0) {
          setCooldownSeconds(mapped.cooldownSeconds);
        }
        setError(mapped.message);
      } else {
        setSent(true);
        setCooldownSeconds(60);
      }
    } catch {
      setError("Password reset is temporarily unavailable. Try again shortly.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Password Recovery"
      title="Reset your password"
      subtitle="Enter the email address associated with your IntelliFlow account and we will send a recovery link."
      footer={
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/login"
            className="font-medium text-coral hover:text-coral-hover underline underline-offset-4"
          >
            Back to sign in
          </Link>
          <Link href="/signup" className="text-ink-muted hover:text-ink transition-colors">
            Create account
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
            Configure <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to use password recovery.
          </p>
        </div>
      ) : sent ? (
        <div className="rounded-lg border border-emerald/35 bg-emerald-soft p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircleIcon className="w-5 h-5 text-emerald shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Recovery link sent</h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                If an account exists for <strong className="text-ink">{email.trim()}</strong>, a password reset link has been dispatched to your inbox.
              </p>
            </div>
          </div>
          <div className="pt-1">
            <Link href="/login">
              <Button variant="secondary" size="sm">
                Return to sign in
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="forgot-email" className="block text-xs font-medium text-ink">
              Account email
            </label>
            <input
              id="forgot-email"
              type="email"
              autoComplete="email"
              required
              placeholder="name@organization.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border border-rule-strong bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-coral focus:outline-none transition-colors"
            />
          </div>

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
            disabled={submitting || cooldownSeconds > 0}
            className="w-full"
          >
            {submitting
              ? "Sending link…"
              : cooldownSeconds > 0
              ? `Please wait (${cooldownSeconds}s)`
              : "Send reset instructions"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
