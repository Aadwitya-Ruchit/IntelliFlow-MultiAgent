"use client";

import React, { useState } from "react";
import { CheckCircleIcon, SparklesIcon, CopyIcon, DownloadIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

type PreviewMode = "chat" | "trace" | "document";

const PREVIEW_MODES: { id: PreviewMode; label: string }[] = [
  { id: "chat", label: "AI Chat" },
  { id: "trace", label: "5-Agent Trace" },
  { id: "document", label: "Output Report" },
];

const TRACE_STEPS = [
  { role: "Planner", color: "#38BDF8", note: "Scoped 4 comparison axes" },
  { role: "Researcher", color: "#FF6363", note: "Gathered architectural tradeoffs" },
  { role: "Analyst", color: "#34D399", note: "Synthesized failure & latency data" },
  { role: "Writer", color: "#FBBF24", note: "Structured Markdown brief" },
  { role: "Reviewer", color: "#71717A", note: "Verified clarity & claims" },
];

export function ProductPreview({ className }: { compact?: boolean; className?: string }) {
  const [mode, setMode] = useState<PreviewMode>("chat");

  return (
    <div className={cn("relative", className)}>
      {/* Restrained Raycast-style Coral Diffusion Behind Window */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-8 -bottom-10 top-12 rounded-full blur-3xl opacity-55 dark:opacity-75"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 65%, rgba(255, 99, 99, 0.22) 0%, rgba(217, 20, 45, 0.08) 45%, transparent 75%)",
        }}
      />

      {/* Product Window */}
      <div className="relative rounded-xl border border-rule-strong bg-surface overflow-hidden">
        {/* Top Window Chrome */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-rule bg-surface-elevated">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-coral/75" />
              <span className="w-2.5 h-2.5 rounded-full bg-rule-strong" />
              <span className="w-2.5 h-2.5 rounded-full bg-rule-strong" />
            </div>
            <span className="text-[12px] font-mono text-ink-muted hidden sm:inline">
              IntelliFlow Workspace
            </span>
          </div>

          {/* Interactive Mode Switcher */}
          <div className="flex items-center gap-1 rounded-sm border border-rule bg-canvas p-0.5">
            {PREVIEW_MODES.map((item) => {
              const active = item.id === mode;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-[5px] text-[11px] font-medium transition-colors duration-150 cursor-pointer",
                    active
                      ? "bg-surface-elevated text-ink border border-rule"
                      : "text-ink-muted hover:text-ink border border-transparent"
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Workspace Body */}
        <div className="p-5 sm:p-7 space-y-5 bg-surface">
          {/* Prompt Message */}
          <div className="flex items-start justify-end">
            <div className="max-w-xl rounded-lg border border-rule-strong bg-surface-elevated px-4 py-3 text-sm text-ink leading-relaxed">
              Analyze the latency and reliability tradeoffs of sequential multi-agent orchestration for technical reports.
            </div>
          </div>

          {/* Mode Content */}
          {mode === "chat" && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-xs font-mono text-ink-muted">
                <SparklesIcon className="w-3.5 h-3.5 text-coral" />
                <span>IntelliFlow</span>
                <span className="text-ink-faint">·</span>
                <span className="inline-flex items-center gap-1.5 text-emerald">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald" />
                  Audited by Reviewer
                </span>
              </div>

              <div className="rounded-lg border border-rule bg-canvas/70 p-4 sm:p-5 space-y-3">
                <h4 className="text-sm font-medium text-ink">
                  Sequential Orchestration vs. Single-Pass Generation
                </h4>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Passing structured handoffs across <span className="text-ink">Planner, Researcher, Analyst, Writer, and Reviewer</span> separates retrieval from synthesis and prevents silent drift on multi-part deliverables.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                  {[
                    { label: "Error Isolation", value: "Per-stage retry" },
                    { label: "Fact Audit", value: "Reviewer gate" },
                    { label: "Deliverable", value: "Exportable .md" },
                  ].map((metric) => (
                    <div
                      key={metric.label}
                      className="rounded-md border border-rule bg-surface px-3 py-2"
                    >
                      <p className="text-[11px] font-mono text-ink-faint">{metric.label}</p>
                      <p className="text-xs font-medium text-ink mt-0.5">{metric.value}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {mode === "trace" && (
            <div className="rounded-lg border border-rule bg-canvas/70 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between text-xs font-mono text-ink-muted">
                <span>Sequential Handoff Trace</span>
                <span className="text-emerald">5 / 5 completed</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                {TRACE_STEPS.map((step, index) => (
                  <div
                    key={step.role}
                    className="rounded-md border border-rule bg-surface p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: step.color }}
                      />
                      <span className="text-[10px] font-mono text-ink-faint">0{index + 1}</span>
                    </div>
                    <p className="text-xs font-medium text-ink">{step.role}</p>
                    <p className="text-[11px] text-ink-muted leading-snug">{step.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === "document" && (
            <div className="rounded-lg border border-rule bg-canvas/70 p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-rule">
                <div className="flex items-center gap-2 text-xs font-mono text-ink">
                  <CheckCircleIcon className="w-3.5 h-3.5 text-emerald" />
                  <span>orchestration-brief.md</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-mono text-ink-muted">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-rule bg-surface">
                    <CopyIcon className="w-3 h-3" />
                    Copy
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[5px] border border-rule bg-surface">
                    <DownloadIcon className="w-3 h-3" />
                    Export
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs font-mono text-ink-muted">
                <p className="text-ink"># Executive Findings</p>
                <p>## 1. Stage-Level Determinism</p>
                <p className="text-ink-faint">
                  - Each specialist reads verified state from the previous stage instead of raw chat noise.
                </p>
                <p className="text-ink-faint">
                  - Final synthesis undergoes automated consistency checks before delivery.
                </p>
              </div>
            </div>
          )}

          {/* Bottom Composer Strip */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-rule bg-canvas px-4 py-2.5">
            <span className="text-xs text-ink-faint truncate">
              Ask IntelliFlow anything to plan, research, analyze, or draft...
            </span>
            <span className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-coral text-white text-xs font-medium shrink-0">
              ↑
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
