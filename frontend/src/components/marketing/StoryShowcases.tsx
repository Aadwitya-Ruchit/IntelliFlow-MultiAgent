"use client";

import React, { useState } from "react";
import { cn } from "@/lib/utils";
import {
  CheckCircleIcon,
  CopyIcon,
  DownloadIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TerminalIcon,
  WorkflowsIcon,
} from "@/components/ui/Icons";

/**
 * Diagonal atmospheric red/coral light streaks behind the centered opening hero.
 */
export function HeroLightStreaks() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Central atmospheric radial haze */}
      <div
        className="absolute left-1/2 top-[12%] -translate-x-1/2 w-[920px] h-[520px] rounded-full opacity-30 dark:opacity-55 blur-3xl"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(255, 99, 99, 0.24) 0%, rgba(217, 20, 45, 0.1) 42%, transparent 74%)",
        }}
      />

      {/* Diagonal crisp light beams matching Raycast pulse geometry */}
      <svg
        viewBox="0 0 1440 720"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full opacity-55 dark:opacity-90 animate-streak-drift"
      >
        <defs>
          <linearGradient id="if-streak-1" x1="15%" y1="0%" x2="72%" y2="90%">
            <stop offset="0%" stopColor="#FF6363" stopOpacity="0" />
            <stop offset="45%" stopColor="#FF6363" stopOpacity="0.28" />
            <stop offset="68%" stopColor="#D9142D" stopOpacity="0.18" />
            <stop offset="100%" stopColor="#D9142D" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="if-streak-2" x1="80%" y1="5%" x2="28%" y2="95%">
            <stop offset="0%" stopColor="#FF6363" stopOpacity="0" />
            <stop offset="48%" stopColor="#FF6363" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#D9142D" stopOpacity="0" />
          </linearGradient>
        </defs>

        <polygon points="180,-40 420,-40 940,760 660,760" fill="url(#if-streak-1)" />
        <polygon points="560,-60 720,-60 1160,760 980,760" fill="url(#if-streak-1)" opacity="0.65" />
        <polygon points="1020,-40 1240,-40 620,760 440,760" fill="url(#if-streak-2)" />

        <line
          x1="310"
          y1="-20"
          x2="810"
          y2="740"
          stroke="#FF6363"
          strokeOpacity="0.22"
          strokeWidth="1"
        />
        <line
          x1="1120"
          y1="-20"
          x2="530"
          y2="740"
          stroke="#FF6363"
          strokeOpacity="0.16"
          strokeWidth="1"
        />
      </svg>

      {/* Bottom fade into exact canvas color */}
      <div
        className="absolute inset-x-0 bottom-0 h-44"
        style={{
          background: "linear-gradient(to bottom, transparent 0%, var(--canvas) 100%)",
        }}
      />
    </div>
  );
}

/**
 * Split statement + 2x2 quiet hairline-bordered interactive bento.
 */
const BENTO_MODULES = [
  {
    id: "chat",
    title: "AI Chat",
    metric: "Direct prompt",
    icon: SparklesIcon,
    accent: "#FF6363",
    detail: "Conversational input without multi-field forms.",
  },
  {
    id: "agents",
    title: "5 Specialists",
    metric: "Sequential order",
    icon: WorkflowsIcon,
    accent: "#38BDF8",
    detail: "Planner through Reviewer in deterministic handoffs.",
  },
  {
    id: "artifacts",
    title: "Markdown Docs",
    metric: "Ready to export",
    icon: TerminalIcon,
    accent: "#FBBF24",
    detail: "Structured headings, lists, code, and downloads.",
  },
  {
    id: "security",
    title: "Verified Access",
    metric: "Bearer JWT",
    icon: ShieldCheckIcon,
    accent: "#34D399",
    detail: "Isolated user runs backed by Supabase session tokens.",
  },
];

export function StatementBentoShowcase() {
  const [selected, setSelected] = useState("chat");

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
      {/* Left Statement */}
      <div className="lg:col-span-5 space-y-5">
        <p className="text-[12px] font-mono uppercase tracking-[0.14em] text-coral">
          Unified Workspace
        </p>
        <h2 className="text-3xl sm:text-[42px] font-medium tracking-[-0.03em] leading-[1.12] text-ink">
          Built to turn plain prompts into verified work.
        </h2>
        <p className="text-base sm:text-[17px] text-ink-muted leading-relaxed max-w-md">
          Chat stays simple on the surface while five focused specialists execute in sequence underneath.
        </p>
      </div>

      {/* Right 2x2 Hairline Matrix */}
      <div className="lg:col-span-7">
        <div className="grid grid-cols-1 sm:grid-cols-2 rounded-xl border border-rule bg-surface overflow-hidden">
          {BENTO_MODULES.map((mod, idx) => {
            const Icon = mod.icon;
            const active = selected === mod.id;
            return (
              <button
                key={mod.id}
                type="button"
                onClick={() => setSelected(mod.id)}
                className={cn(
                  "text-left p-6 sm:p-7 transition-colors duration-150 cursor-pointer relative",
                  idx % 2 === 0 && "sm:border-r border-rule",
                  idx < 2 && "border-b border-rule",
                  idx === 2 && "border-b sm:border-b-0 border-rule",
                  active ? "bg-surface-elevated" : "bg-surface hover:bg-surface-elevated/55"
                )}
              >
                <div className="flex items-center justify-between mb-6">
                  <span className="w-9 h-9 rounded-sm border border-rule bg-canvas flex items-center justify-center">
                    <Icon className="w-4 h-4" style={{ color: mod.accent }} />
                  </span>
                  <span className="text-[11px] font-mono text-ink-faint">{mod.metric}</span>
                </div>
                <h3 className="text-base font-medium text-ink">{mod.title}</h3>
                <p className="text-[13px] text-ink-muted mt-1.5 leading-relaxed">{mod.detail}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/**
 * Three tall visual product cards (Research, Analysis, Documents).
 */
export function TripleVisualCards() {
  return (
    <div id="research-showcase" className="grid grid-cols-1 md:grid-cols-3 gap-5">
      {/* Card 1: Research */}
      <div className="rounded-xl border border-rule bg-surface p-6 flex flex-col justify-between gap-6">
        <div className="rounded-lg border border-rule bg-canvas p-4 space-y-2.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-faint">
            <span>Evidence Matrix</span>
            <span className="text-coral">RS-02</span>
          </div>
          {[
            { source: "Queue latency logs", tag: "Verified" },
            { source: "Auth bearer boundary", tag: "Verified" },
            { source: "Stage retry policy", tag: "Indexed" },
          ].map((row) => (
            <div
              key={row.source}
              className="flex items-center justify-between rounded-[6px] border border-rule bg-surface px-3 py-2 text-xs"
            >
              <span className="text-ink truncate">{row.source}</span>
              <span className="text-[10px] font-mono text-emerald shrink-0">{row.tag}</span>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-medium text-ink">Structured Research</h3>
          <p className="text-sm text-ink-muted leading-relaxed">
            Gathers focused facts and constraints before synthesis begins.
          </p>
        </div>
      </div>

      {/* Card 2: Analysis */}
      <div className="rounded-xl border border-rule bg-surface p-6 flex flex-col justify-between gap-6">
        <div className="rounded-lg border border-rule bg-canvas p-4 space-y-3">
          <div className="flex items-center justify-between text-[11px] font-mono text-ink-faint">
            <span>Signal Evaluation</span>
            <span className="text-emerald">AN-03</span>
          </div>
          {[
            { label: "Coverage", pct: "94%", color: "#34D399" },
            { label: "Traceability", pct: "89%", color: "#38BDF8" },
            { label: "Consistency", pct: "96%", color: "#FF6363" },
          ].map((bar) => (
            <div key={bar.label} className="space-y-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-ink-muted">{bar.label}</span>
                <span className="font-mono text-ink">{bar.pct}</span>
              </div>
              <div className="h-1.5 rounded-full bg-surface-elevated overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: bar.pct, backgroundColor: bar.color }}
                />
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-medium text-ink">Deep Analysis</h3>
          <p className="text-sm text-ink-muted leading-relaxed">
            Compares options, isolates risks, and scores key tradeoffs.
          </p>
        </div>
      </div>

      {/* Card 3: Documents */}
      <div className="rounded-xl border border-rule bg-surface p-6 flex flex-col justify-between gap-6">
        <div className="rounded-lg border border-rule bg-canvas p-4 space-y-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-rule text-[11px] font-mono text-ink-faint">
            <span>report-final.md</span>
            <span className="inline-flex items-center gap-1.5 text-ink-muted">
              <CopyIcon className="w-3 h-3" />
              <DownloadIcon className="w-3 h-3" />
            </span>
          </div>
          <div className="space-y-1.5 text-xs font-mono">
            <p className="text-ink"># Architecture Summary</p>
            <p className="text-ink-muted text-[11px]">## Audited Recommendations</p>
            <p className="text-ink-faint text-[11px]">- Deterministic 5-stage handoff</p>
            <p className="text-ink-faint text-[11px]">- Persistent PostgreSQL history</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <h3 className="text-lg font-medium text-ink">Deliverable Reports</h3>
          <p className="text-sm text-ink-muted leading-relaxed">
            Clean Markdown documents ready to copy, read, or download.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * 2-column workflow execution & document synthesis showcase.
 */
export function WorkflowDocumentBento() {
  return (
    <div id="document-showcase" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Left: Live Execution Queue */}
      <div className="rounded-xl border border-rule bg-surface p-6 sm:p-8 flex flex-col justify-between gap-8">
        <div className="space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-coral">
            Workflow Engine
          </p>
          <h3 className="text-2xl font-medium tracking-[-0.02em] text-ink">
            Every step persisted and inspectable.
          </h3>
        </div>

        <div className="rounded-lg border border-rule bg-canvas p-4 space-y-2.5">
          {[
            { name: "Planner · Outline scoped", status: "Done", color: "#34D399" },
            { name: "Researcher · Evidence compiled", status: "Done", color: "#34D399" },
            { name: "Analyst · Insights ranked", status: "Done", color: "#34D399" },
            { name: "Writer · Markdown generated", status: "Active", color: "#FF6363" },
            { name: "Reviewer · Consistency audit", status: "Next", color: "#71717A" },
          ].map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between rounded-[6px] border border-rule bg-surface px-3.5 py-2 text-xs"
            >
              <span className="flex items-center gap-2.5 text-ink">
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: item.color }}
                />
                {item.name}
              </span>
              <span className="font-mono text-[11px] text-ink-muted">{item.status}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Right: Final Audited Artifact */}
      <div className="rounded-xl border border-rule bg-surface p-6 sm:p-8 flex flex-col justify-between gap-8">
        <div className="space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-emerald">
            Verified Output
          </p>
          <h3 className="text-2xl font-medium tracking-[-0.02em] text-ink">
            Reviewed before it reaches your screen.
          </h3>
        </div>

        <div className="rounded-lg border border-rule bg-canvas p-5 space-y-3.5">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 text-emerald">
              <CheckCircleIcon className="w-3.5 h-3.5" />
              Reviewer passed
            </span>
            <span className="text-ink-faint">v1.0 · Markdown</span>
          </div>
          <div className="space-y-2 border-t border-rule pt-3 text-xs text-ink-muted leading-relaxed">
            <p className="text-ink font-medium">Executive Synthesis</p>
            <p>
              All claims trace directly to upstream analyst findings with formatted headings, code blocks, and action summaries preserved.
            </p>
          </div>
          <div className="flex items-center gap-2 pt-1 text-[11px] font-mono text-ink-faint">
            <span className="px-2 py-0.5 rounded-[5px] border border-rule bg-surface">Copy</span>
            <span className="px-2 py-0.5 rounded-[5px] border border-rule bg-surface">Download .md</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Hairline wireframe schematic bento.
 */
export function UnifiedSchematicBento() {
  return (
    <div
      id="unified-showcase"
      className="rounded-xl border border-rule bg-surface overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-center"
    >
      {/* Left Copy */}
      <div className="lg:col-span-5 p-7 sm:p-10 space-y-4">
        <p className="text-[11px] font-mono uppercase tracking-[0.14em] text-ink-muted">
          Architecture
        </p>
        <h2 className="text-3xl sm:text-[38px] font-medium tracking-[-0.025em] leading-[1.14] text-ink">
          One unified system. Zero glue code.
        </h2>
        <p className="text-sm sm:text-base text-ink-muted leading-relaxed">
          Authentication, orchestration, live execution tracking, and document storage operate as one cohesive stack.
        </p>
      </div>

      {/* Right Isometric Hairline Schematic SVG */}
      <div className="lg:col-span-7 border-t lg:border-t-0 lg:border-l border-rule bg-canvas/60 p-6 sm:p-10 flex items-center justify-center">
        <svg
          viewBox="0 0 560 280"
          fill="none"
          className="w-full max-w-[520px] h-auto"
          aria-label="IntelliFlow system architecture schematic"
        >
          {/* Base perspective grid lines */}
          <path
            d="M40 200 L280 70 L520 200 L280 265 Z"
            stroke="var(--rule-strong)"
            strokeWidth="1"
            strokeDasharray="3 4"
          />
          <path
            d="M120 190 L280 105 L440 190 L280 240 Z"
            stroke="var(--rule)"
            strokeWidth="1"
          />

          {/* Isometric Node 1: Frontend Client */}
          <g>
            <polygon
              points="135,140 205,105 275,140 205,175"
              fill="var(--surface)"
              stroke="#38BDF8"
              strokeWidth="1.25"
            />
            <text
              x="205"
              y="144"
              textAnchor="middle"
              fill="currentColor"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              Chat UI
            </text>
          </g>

          {/* Isometric Node 2: Orchestration Core */}
          <g>
            <polygon
              points="210,85 280,50 350,85 280,120"
              fill="var(--surface)"
              stroke="#FF6363"
              strokeWidth="1.5"
            />
            <text
              x="280"
              y="89"
              textAnchor="middle"
              fill="#FF6363"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              5 Agents
            </text>
          </g>

          {/* Isometric Node 3: Verified Store */}
          <g>
            <polygon
              points="285,140 355,105 425,140 355,175"
              fill="var(--surface)"
              stroke="#34D399"
              strokeWidth="1.25"
            />
            <text
              x="355"
              y="144"
              textAnchor="middle"
              fill="currentColor"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              Artifacts
            </text>
          </g>

          {/* Connecting signal vectors */}
          <path
            d="M240 122 L255 108"
            stroke="#FF6363"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M320 122 L305 108"
            stroke="#34D399"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M205 175 L280 215 L355 175"
            stroke="var(--rule-strong)"
            strokeWidth="1"
          />
          <circle cx="280" cy="215" r="4" fill="#FF6363" />
        </svg>
      </div>
    </div>
  );
}

/**
 * Sculpted command-key visual lit softly from underneath in coral.
 */
export function ClosingKeyboardVisual() {
  return (
    <div aria-hidden="true" className="relative mx-auto max-w-md pt-4 pb-2 select-none">
      {/* Subtle Coral Underglow */}
      <div
        className="pointer-events-none absolute left-1/2 bottom-2 -translate-x-1/2 w-72 h-24 rounded-full blur-2xl opacity-65"
        style={{
          background:
            "radial-gradient(circle, rgba(255,99,99,0.42) 0%, rgba(217,20,45,0.14) 55%, transparent 78%)",
        }}
      />

      {/* Minimal Keyboard Keycaps Row */}
      <div className="relative flex items-center justify-center gap-2.5">
        {["⌘", "I", "F", "↵"].map((keyLabel, index) => {
          const isAccent = index === 3;
          return (
            <div
              key={keyLabel}
              className={cn(
                "h-14 rounded-lg border flex items-center justify-center font-mono text-sm transition-transform duration-300",
                index === 0 ? "w-16" : index === 3 ? "w-20" : "w-14",
                isAccent
                  ? "border-coral/60 bg-coral/15 text-coral"
                  : "border-rule-strong bg-surface text-ink-muted"
              )}
            >
              {keyLabel}
            </div>
          );
        })}
      </div>
    </div>
  );
}
