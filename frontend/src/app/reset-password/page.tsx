"use client";

import React, { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";
import { AuthShell } from "@/components/auth/AuthShell";
import { PasswordInput } from "@/components/auth/PasswordInput";
import { Button } from "@/components/ui/Button";
import { CheckCircleIcon } from "@/components/ui/Icons";
import { mapAuthError } from "@/lib/authHelpers.mjs";
import { getSupabaseClient } from "@/lib/supabase";

export default function ResetPasswordPage() {
  const router = useRouter();
  const { session, loading, isConfigured } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [updated, setUpdated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [recoveryReady, setRecoveryReady] = useState(false);

  const submittingRef = useRef(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN") {
        setRecoveryReady(true);
      }
    });

    if (session) {
      setRecoveryReady(true);
    }

    return () => subscription.unsubscribe();
  }, [session]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submittingRef.current || submitting) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError("Supabase authentication is not configured in this environment.");
      return;
    }

    if (password.length < 6) {
      setError("New password must be at least 6 characters long.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    submittingRef.current = true;
    setError("");
    setSubmitting(true);

    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
      });

      if (updateError) {
        setError(mapAuthError(updateError, "reset_password").message);
      } else {
        setUpdated(true);
      }
    } catch {
      setError("Password update is temporarily unavailable. Try again shortly.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <AuthShell
      eyebrow="Security Update"
      title="Set a new password"
      subtitle="Choose a strong password for your IntelliFlow workspace account."
      footer={
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/login"
            className="font-medium text-coral hover:text-coral-hover underline underline-offset-4"
          >
            Back to sign in
          </Link>
          <Link href="/forgot-password" className="text-ink-muted hover:text-ink transition-colors">
            Request new link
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
            <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> to reset passwords.
          </p>
        </div>
      ) : updated ? (
        <div className="rounded-lg border border-emerald/35 bg-emerald-soft p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <CheckCircleIcon className="w-5 h-5 text-emerald shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-ink">Password updated</h2>
              <p className="text-xs text-ink-muted leading-relaxed">
                Your password has been changed. You can now continue directly into your workspace.
              </p>
            </div>
          </div>
          <div className="pt-1 flex items-center gap-3">
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={() => router.replace(session ? "/dashboard" : "/login")}
            >
              {session ? "Open dashboard" : "Sign in"}
            </Button>
          </div>
        </div>
      ) : !loading && !session && !recoveryReady ? (
        <div className="rounded-lg border border-rule-strong bg-surface-elevated p-4 space-y-3 text-xs">
          <p className="font-medium text-ink">Active recovery link required</p>
          <p className="text-ink-muted leading-relaxed">
            Open this page using the password recovery link sent to your email, or request a fresh reset link.
          </p>
          <Link href="/forgot-password" className="inline-block">
            <Button variant="secondary" size="sm">
              Request recovery link
            </Button>
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <PasswordInput
            id="reset-password"
            label="New password"
            hint="Min. 6 characters"
            autoComplete="new-password"
            required
            minLength={6}
            placeholder="Enter new password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />

          <PasswordInput
            id="reset-confirm-password"
            label="Confirm new password"
            autoComplete="new-password"
            required
            minLength={6}
            placeholder="Re-enter new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-coral-border bg-coral-soft px-3.5 py-2.5 text-xs text-coral"
            >
              {error}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            size="lg"
            disabled={submitting}
            className="w-full"
          >
            {submitting ? "Updating password…" : "Update password"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
