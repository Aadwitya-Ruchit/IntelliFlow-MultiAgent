"use client";

import React from "react";
import Link from "next/link";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

interface AuthShellProps {
  title: string;
  subtitle: string;
  eyebrow?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

const PIPELINE_STEPS = [
  { step: "01", name: "Planner", desc: "Deconstructs goals into structured steps", color: "#38BDF8" },
  { step: "02", name: "Researcher", desc: "Gathers grounded evidence & sources", color: "#FF6363" },
  { step: "03", name: "Analyst", desc: "Synthesizes patterns & comparisons", color: "#34D399" },
  { step: "04", name: "Writer", desc: "Compiles structured deliverable drafts", color: "#FBBF24" },
  { step: "05", name: "Reviewer", desc: "Audits outputs before completion", color: "#52525B" },
];

export function AuthShell({
  title,
  subtitle,
  eyebrow = "IntelliFlow Workspace",
  children,
  footer,
}: AuthShellProps) {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      {/* Top Bar */}
      <header className="w-full border-b border-rule bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-5 sm:px-6 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 group focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className="w-7 h-7 rounded-sm bg-coral/15 border border-coral/40 text-coral flex items-center justify-center transition-colors duration-150 group-hover:bg-coral group-hover:text-white"
            >
              <svg viewBox="0 0 16 16" fill="none" className="w-3.5 h-3.5" aria-hidden="true">
                <path
                  d="M3 4.5h10M3 8h6.5M3 11.5h10"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="font-semibold text-[15px] tracking-[-0.015em] text-ink">
              IntelliFlow
            </span>
          </Link>

          <div className="flex items-center gap-3">
            <Link
              href="/features"
              className="hidden sm:inline text-xs font-medium text-ink-muted hover:text-ink transition-colors"
            >
              Features
            </Link>
            <Link
              href="/how-it-works"
              className="hidden sm:inline text-xs font-medium text-ink-muted hover:text-ink transition-colors"
            >
              How it works
            </Link>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-16 overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 raycast-ambient-coral" />

        <div className="relative z-10 w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center animate-in-subtle">
          {/* Left Column */}
          <div className="hidden lg:flex lg:col-span-6 flex-col justify-between space-y-8 pr-4">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-rule bg-surface px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-ink-muted shadow-sm">
                <span className="w-1.5 h-1.5 rounded-full bg-coral" />
                <span>Five-Agent Workspace</span>
              </div>

              <h2 className="text-3xl xl:text-4xl font-bold leading-[1.1] tracking-[-0.03em] text-ink">
                One workspace for AI chat, research, and structured execution.
              </h2>

              <p className="text-sm text-ink-muted leading-relaxed max-w-md">
                Ask questions in natural language and inspect how Planner, Researcher, Analyst, Writer, and Reviewer collaborate to produce your deliverables.
              </p>
            </div>

            <div className="rounded-xl border border-rule-strong bg-surface p-5 space-y-3">
              <div className="flex items-center justify-between pb-2.5 border-b border-rule text-[11px] font-mono uppercase tracking-[0.14em] text-ink-muted">
                <span>Sequential Pipeline</span>
                <span className="text-emerald">JWT Protected</span>
              </div>

              <div className="space-y-2">
                {PIPELINE_STEPS.map((item, idx) => (
                  <div
                    key={item.step}
                    className="flex items-center gap-3 rounded-lg border border-rule bg-canvas px-3 py-2.5"
                  >
                    <span
                      className="w-6 h-6 rounded-sm text-[10px] font-mono font-semibold text-white flex items-center justify-center shrink-0"
                      style={{ backgroundColor: item.color }}
                    >
                      {item.step}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-ink">{item.name}</p>
                      <p className="text-[11px] text-ink-muted truncate">{item.desc}</p>
                    </div>
                    {idx < PIPELINE_STEPS.length - 1 && (
                      <span className="text-[10px] font-mono text-ink-faint shrink-0">
                        next →
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Form Card Right Column */}
          <div className="lg:col-span-6 w-full max-w-md mx-auto">
            <div className="rounded-xl border border-rule-strong bg-surface p-6 sm:p-8 space-y-6">
              <div className="space-y-1.5">
                <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-coral">
                  {eyebrow}
                </p>
                <h1 className="text-2xl sm:text-[1.75rem] font-bold tracking-tight text-ink">
                  {title}
                </h1>
                <p className="text-sm text-ink-muted leading-relaxed">{subtitle}</p>
              </div>

              {children}

              {footer && (
                <div className="pt-4 border-t border-rule text-xs text-ink-muted">
                  {footer}
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
