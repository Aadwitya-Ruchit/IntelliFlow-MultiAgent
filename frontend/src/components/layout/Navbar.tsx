"use client";

import React, { useEffect, useRef, useState } from "react";
import { BackendStatus } from "@/components/dashboard/BackendStatus";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import {
  ChevronDownIcon,
  MenuIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
} from "@/components/ui/Icons";
import { Button } from "@/components/ui/Button";
import { ViewTab } from "@/types";
import { cn } from "@/lib/utils";
import { useAuth } from "@/components/auth/AuthProvider";

interface NavbarProps {
  className?: string;
  activeTab: ViewTab;
  onNewWorkflow?: () => void;
  onOpenSettings?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenMobileNav?: () => void;
}

function getUserInitials(email?: string): string {
  if (!email) return "IF";
  const local = email.split("@")[0] ?? "";
  const parts = local.split(/[._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return local.slice(0, 2).toUpperCase() || "IF";
}

export function Navbar({
  className,
  activeTab,
  onNewWorkflow,
  onOpenSettings,
  onOpenCommandPalette,
  onOpenMobileNav,
}: NavbarProps) {
  const { user, signOut } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleEscape);
    };
  }, []);

  const getTabLabel = (tab: ViewTab) => {
    switch (tab) {
      case "workspace":
      case "dashboard":
        return "AI Chat";
      case "workflows":
        return "Workflows Pipeline";
      case "agents":
        return "Agents Fleet";
      case "activity":
        return "Execution & Audit Stream";
      case "settings":
        return "System & API Configuration";
    }
  };

  const userEmail = user?.email ?? "Signed-in account";
  const initials = getUserInitials(user?.email);

  return (
    <header
      className={cn(
        "sticky top-0 z-20 flex h-14 w-full items-center justify-between border-b border-rule bg-surface/90 backdrop-blur-sm px-4 gap-3",
        className
      )}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {onOpenMobileNav && (
          <button
            type="button"
            onClick={onOpenMobileNav}
            aria-label="Open navigation menu"
            className="md:hidden inline-flex items-center justify-center h-8 w-8 rounded-md border border-rule bg-canvas text-ink cursor-pointer"
          >
            <MenuIcon className="w-4 h-4" />
          </button>
        )}

        <span className="hidden sm:inline font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
          workspace
        </span>
        <span className="hidden sm:inline text-ink-faint" aria-hidden="true">
          /
        </span>
        <span className="truncate text-sm font-medium text-ink tracking-tight">
          {getTabLabel(activeTab)}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="hidden sm:flex items-center gap-2 px-2.5 py-1.5 rounded-md border border-rule bg-canvas text-xs text-ink-muted hover:text-ink hover:border-rule-strong transition-colors duration-150 cursor-pointer"
        >
          <SearchIcon className="w-3.5 h-3.5" />
          <span>Quick find</span>
          <kbd className="font-mono text-[10px] text-ink-muted border border-rule px-1.5 py-0.5 rounded-sm bg-surface">
            ⌘K
          </kbd>
        </button>

        <BackendStatus compact tone="paper" className="hidden lg:inline-flex" />

        <ThemeToggle compact />

        {/* Compact Responsive Profile Menu */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setProfileOpen((prev) => !prev)}
            aria-haspopup="menu"
            aria-expanded={profileOpen}
            aria-label={`Account menu for ${userEmail}`}
            title={userEmail}
            className="inline-flex items-center gap-2 h-8 pl-1.5 pr-2 rounded-md border border-rule bg-canvas hover:border-rule-strong text-xs text-ink transition-colors cursor-pointer"
          >
            <span className="w-5 h-5 rounded-full bg-coral-soft border border-coral-border text-coral font-mono text-[10px] font-semibold flex items-center justify-center shrink-0">
              {initials}
            </span>
            <span className="hidden xl:inline max-w-[140px] truncate text-xs text-ink-muted">
              {userEmail}
            </span>
            <ChevronDownIcon
              className={cn(
                "w-3 h-3 text-ink-faint transition-transform duration-150",
                profileOpen && "rotate-180 text-ink"
              )}
            />
          </button>

          {profileOpen && (
            <div
              role="menu"
              aria-label="Account options"
              className="absolute right-0 mt-2 w-64 rounded-xl border border-rule-strong bg-surface shadow-editorial-lg p-1.5 z-40"
            >
              <div className="px-3 py-2.5 border-b border-rule space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                    Signed in
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald" />
                    Active
                  </span>
                </div>
                <p className="text-xs font-medium text-ink truncate" title={userEmail}>
                  {userEmail}
                </p>
              </div>

              <div className="py-1 space-y-0.5">
                {onOpenSettings && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors text-left cursor-pointer"
                  >
                    <SettingsIcon className="w-3.5 h-3.5" />
                    <span>Workspace Settings</span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setProfileOpen(false);
                    void signOut();
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-md text-xs font-medium text-coral hover:bg-coral-soft transition-colors text-left cursor-pointer"
                >
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          icon={<PlusIcon className="w-3.5 h-3.5" />}
          onClick={onNewWorkflow}
        >
          <span className="hidden sm:inline">New Chat</span>
          <span className="sm:hidden">New</span>
        </Button>
      </div>
    </header>
  );
}
