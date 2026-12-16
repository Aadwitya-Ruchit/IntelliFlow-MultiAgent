"use client";

import React, { useState } from "react";
import {
  SettingsIcon,
  ServerIcon,
  CheckCircleIcon,
  ShieldCheckIcon,
} from "@/components/ui/Icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { BackendStatus } from "@/components/dashboard/BackendStatus";
import { useTheme } from "@/components/theme/ThemeProvider";
import { useAuth } from "@/components/auth/AuthProvider";
import { cn } from "@/lib/utils";

const CONFIGURED_API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

export function SettingsWorkspace() {
  const { theme, setTheme } = useTheme();
  const { user, signOut } = useAuth();
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <div className="pb-3 border-b border-rule">
        <div className="flex items-center gap-2">
          <SettingsIcon className="w-5 h-5 text-coral" />
          <h1 className="text-lg font-bold tracking-tight text-ink">
            Workspace &amp; System Settings
          </h1>
        </div>
        <p className="text-xs text-ink-muted mt-1">
          Inspect FastAPI backend connectivity, switch interface themes, and manage your active Supabase session.
        </p>
      </div>

      <form onSubmit={handleSave} className="space-y-5">
        {/* Backend Connectivity */}
        <div className="p-5 rounded-xl border border-rule bg-surface space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ServerIcon className="w-4 h-4 text-cyan" />
              <span className="text-xs font-semibold text-ink">
                FastAPI Backend Endpoint
              </span>
            </div>
            <Badge variant="info" size="sm">
              REST / ASGI
            </Badge>
          </div>

          <p className="text-xs text-ink-muted leading-relaxed">
            Configured via <code className="font-mono text-ink">NEXT_PUBLIC_API_URL</code>. Health checks poll <code className="font-mono text-ink">/api/v1/health</code>.
          </p>

          <div className="rounded-lg border border-rule bg-canvas px-3 py-2 text-xs font-mono text-ink">
            {CONFIGURED_API_URL}
          </div>

          <div className="pt-1">
            <BackendStatus />
          </div>
        </div>

        {/* Theme Appearance */}
        <div className="p-5 rounded-xl border border-rule bg-surface space-y-3 shadow-sm">
          <div className="space-y-1">
            <span className="text-xs font-semibold text-ink block">
              Appearance Theme
            </span>
            <p className="text-xs text-ink-muted">
              Choose between the white-first light theme (#FFFFFF) and true black dark theme (#08090B).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setTheme("light")}
              className={cn(
                "rounded-xl border p-3.5 text-left transition-colors cursor-pointer space-y-1",
                theme === "light"
                  ? "border-coral bg-surface-elevated ring-1 ring-coral/35"
                  : "border-rule bg-canvas hover:border-rule-strong"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Light Theme</span>
                <span className="w-4 h-4 rounded-full bg-white border border-rule-strong" />
              </div>
              <p className="text-[11px] font-mono text-ink-muted">#FFFFFF · #171717</p>
            </button>

            <button
              type="button"
              onClick={() => setTheme("dark")}
              className={cn(
                "rounded-xl border p-3.5 text-left transition-colors cursor-pointer space-y-1",
                theme === "dark"
                  ? "border-coral bg-surface-elevated ring-1 ring-coral/35"
                  : "border-rule bg-canvas hover:border-rule-strong"
              )}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Dark Theme</span>
                <span className="w-4 h-4 rounded-full bg-[#08090B] border border-rule-strong" />
              </div>
              <p className="text-[11px] font-mono text-ink-muted">#08090B · #FFFFFF</p>
            </button>
          </div>
        </div>

        {/* Account & Session */}
        <div className="p-5 rounded-xl border border-rule bg-surface space-y-3 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheckIcon className="w-4 h-4 text-emerald" />
              <span className="text-xs font-semibold text-ink">
                Supabase Session
              </span>
            </div>
            <Badge variant="success" size="sm" dot>
              Authenticated
            </Badge>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="text-xs text-ink-muted">
              Signed in as{" "}
              <strong className="text-ink font-mono">{user?.email ?? "Active user"}</strong>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void signOut()}
            >
              Sign out
            </Button>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {saved ? (
            <span className="text-xs text-emerald flex items-center gap-1.5 font-mono">
              <CheckCircleIcon className="w-4 h-4" />
              Preferences updated
            </span>
          ) : (
            <span className="text-xs text-ink-muted font-mono">
              Theme preferences persist locally
            </span>
          )}

          <Button type="submit" variant="primary" size="sm">
            Save Preferences
          </Button>
        </div>
      </form>
    </div>
  );
}
