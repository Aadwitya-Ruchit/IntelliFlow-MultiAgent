"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/components/auth/AuthProvider";
import { Sidebar } from "@/components/layout/Sidebar";
import { Navbar } from "@/components/layout/Navbar";
import { CommandWorkspace } from "@/components/command/CommandWorkspace";
import { WorkflowWorkspace } from "@/components/workflows/WorkflowWorkspace";
import { AgentsWorkspace } from "@/components/agents/AgentsWorkspace";
import { ActivityWorkspace } from "@/components/activity/ActivityWorkspace";
import { SettingsWorkspace } from "@/components/settings/SettingsWorkspace";
import { Button } from "@/components/ui/Button";
import { SearchIcon, CloseIcon, ArrowRightIcon } from "@/components/ui/Icons";
import { ViewTab } from "@/types";

const PALETTE_ROUTES: Array<{ id: ViewTab; label: string; description: string }> = [
  { id: "workspace", label: "Chat", description: "Ask IntelliFlow and view AI responses in a chat-first workspace" },
  { id: "workflows", label: "Workflows", description: "Inspect the five-agent pipeline, execution logs, and artifacts" },
  { id: "agents", label: "Agents Fleet", description: "Explore Planner, Researcher, Analyst, Writer, and Reviewer" },
  { id: "activity", label: "Activity Log", description: "Audit chronological workflow runs and payload traces" },
  { id: "settings", label: "Settings", description: "Monitor FastAPI health, theme, and session configuration" },
];

export default function DashboardPage() {
  const router = useRouter();
  const { session, loading, isConfigured } = useAuth();
  const [activeTab, setActiveTab] = useState<ViewTab>("workspace");
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [chatResetKey, setChatResetKey] = useState(0);
  const [historyVersion, setHistoryVersion] = useState(0);

  // Redirect unauthenticated users to /login
  useEffect(() => {
    if (!loading && isConfigured && !session) {
      router.replace("/login");
    }
  }, [loading, isConfigured, session, router]);

  // Sync with window hash if present
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace("#", "");
      if (hash === "chat") {
        setActiveTab("workspace");
        return;
      }
      if (["workspace", "workflows", "agents", "activity", "settings", "dashboard"].includes(hash)) {
        setActiveTab(hash === "dashboard" ? "workspace" : (hash as ViewTab));
      }
    };

    handleHashChange();
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  // Keyboard shortcut Cmd/Ctrl + K for Quick Find
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setShowCommandPalette((prev) => !prev);
      } else if (event.key === "Escape") {
        setShowCommandPalette(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const handleNavigate = useCallback((tab: ViewTab) => {
    const resolved = tab === "dashboard" ? "workspace" : tab;
    setActiveTab(resolved);
    setMobileNavOpen(false);
    setShowCommandPalette(false);
    if (typeof window !== "undefined") {
      window.location.hash = resolved;
    }
  }, []);

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas text-ink-muted text-sm">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-coral-soft border border-coral-border flex items-center justify-center text-sm font-semibold text-coral">
            IF
          </div>
          <span>Restoring IntelliFlow session…</span>
        </div>
      </main>
    );
  }

  if (!isConfigured) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas p-6 text-ink">
        <div className="max-w-md w-full rounded-xl border border-rule bg-surface p-6 space-y-4 shadow-editorial">
          <h1 className="font-display text-xl text-ink">Supabase authentication required</h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Configure <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
            <code className="font-mono text-ink">NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code> in{" "}
            <code className="font-mono text-ink">.env.local</code> to access the protected dashboard.
          </p>
          <Link href="/" className="inline-block">
            <Button variant="secondary" size="sm">
              Return to overview
            </Button>
          </Link>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="grid min-h-screen place-items-center bg-canvas text-ink-muted text-sm">
        Redirecting to sign in…
      </main>
    );
  }

  const renderActiveView = () => {
    switch (activeTab) {
      case "workspace":
      case "dashboard":
        return (
          <CommandWorkspace
            key={chatResetKey}
            onHistoryUpdated={() => setHistoryVersion((prev) => prev + 1)}
            onInspectInWorkflows={() => handleNavigate("workflows")}
          />
        );
      case "workflows":
        return (
          <WorkflowWorkspace
            refreshKey={historyVersion}
            onGoToChat={() => handleNavigate("workspace")}
          />
        );
      case "agents":
        return <AgentsWorkspace />;
      case "activity":
        return <ActivityWorkspace refreshKey={historyVersion} />;
      case "settings":
        return <SettingsWorkspace />;
      default:
        return (
          <CommandWorkspace
            key={chatResetKey}
            onHistoryUpdated={() => setHistoryVersion((prev) => prev + 1)}
            onInspectInWorkflows={() => handleNavigate("workflows")}
          />
        );
    }
  };

  const filteredPalette = PALETTE_ROUTES.filter(
    (item) =>
      item.label.toLowerCase().includes(paletteQuery.toLowerCase()) ||
      item.description.toLowerCase().includes(paletteQuery.toLowerCase())
  );

  const resolvedNavId: ViewTab = activeTab === "workspace" ? "dashboard" : activeTab;

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-canvas text-ink antialiased font-sans">
      {/* Desktop Left Sidebar */}
      <Sidebar
        className="hidden md:flex"
        activeId={resolvedNavId}
        onNavigate={handleNavigate}
      />

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-ink/40 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative z-10 h-full">
            <Sidebar activeId={resolvedNavId} onNavigate={handleNavigate} className="h-full" />
          </div>
        </div>
      )}

      {/* Main View Area */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        <Navbar
          activeTab={resolvedNavId}
          onNewWorkflow={() => {
            if (typeof window !== "undefined") {
              window.sessionStorage.removeItem("intelliflow-active-conversation-id");
            }
            setChatResetKey((prev) => prev + 1);
            handleNavigate("workspace");
          }}
          onOpenSettings={() => handleNavigate("settings")}
          onOpenCommandPalette={() => {
            setPaletteQuery("");
            setShowCommandPalette(true);
          }}
          onOpenMobileNav={() => setMobileNavOpen(true)}
        />

        <main className="flex-1 overflow-y-auto bg-canvas">
          <div className="mx-auto w-full max-w-7xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-7">
            {renderActiveView()}
          </div>
        </main>
      </div>

      {/* Quick Find Command Palette */}
      {showCommandPalette && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Quick find workspace view"
          className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-ink/35 backdrop-blur-xs"
          onClick={() => setShowCommandPalette(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-rule-strong bg-surface shadow-editorial-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-rule">
              <SearchIcon className="w-4 h-4 text-ink-muted shrink-0" />
              <input
                autoFocus
                type="text"
                value={paletteQuery}
                onChange={(e) => setPaletteQuery(e.target.value)}
                placeholder="Jump to workspace view…"
                className="flex-1 bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCommandPalette(false)}
                aria-label="Close quick find"
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <CloseIcon className="w-4 h-4" />
              </button>
            </div>

            <div className="p-2 max-h-80 overflow-y-auto divide-y divide-rule/50">
              {filteredPalette.length === 0 ? (
                <p className="p-4 text-xs text-ink-muted text-center">No matching views.</p>
              ) : (
                filteredPalette.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className="w-full text-left px-3 py-2.5 rounded-lg hover:bg-surface-elevated transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div>
                      <p className="text-xs font-semibold text-ink">{item.label}</p>
                      <p className="text-[11px] text-ink-muted">{item.description}</p>
                    </div>
                    <ArrowRightIcon className="w-3.5 h-3.5 text-ink-faint shrink-0" />
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
