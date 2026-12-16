"use client";

import React, { useEffect, useState } from "react";
import { SEQUENTIAL_AGENT_STAGES } from "@/lib/agentStages";
import { AgentRole } from "@/types/workforce";
import { PlayIcon, RefreshCwIcon, CheckCircleIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

function StageIcon({ role, color, active }: { role: AgentRole; color: string; active: boolean }) {
  const stroke = active ? color : "currentColor";
  return (
    <svg viewBox="0 0 24 24" fill="none" className="w-4 h-4 shrink-0" aria-hidden="true">
      {role === "planner" && (
        <>
          <rect x="4" y="4" width="16" height="4" rx="1" stroke={stroke} strokeWidth="1.5" />
          <path d="M12 8v4M7 12h10M7 12v4M17 12v4" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" />
          <circle cx="7" cy="18" r="1.5" fill={stroke} />
          <circle cx="17" cy="18" r="1.5" fill={stroke} />
        </>
      )}
      {role === "researcher" && (
        <>
          <circle cx="10.5" cy="10.5" r="5" stroke={stroke} strokeWidth="1.5" />
          <path d="m14.5 14.5 4.5 4.5" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}
      {role === "analyst" && (
        <path d="M5 19v-5M10 19V7M15 19v-8M20 19v-4" stroke={stroke} strokeWidth="1.75" strokeLinecap="round" />
      )}
      {role === "writer" && (
        <path d="M5 7h14M5 12h14M5 17h9" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
      )}
      {role === "reviewer" && (
        <>
          <path d="M12 3.5 19 6.5v5c0 4.2-2.9 7.8-7 9-4.1-1.2-7-4.8-7-9v-5l7-3Z" stroke={stroke} strokeWidth="1.5" />
          <path d="m9.2 12 1.8 1.8 3.8-3.8" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function AgentPipelineVisualizer({ className }: { className?: string }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);

  useEffect(() => {
    if (!isPlaying) return;
    if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const interval = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SEQUENTIAL_AGENT_STAGES.length);
    }, 2400);

    return () => window.clearInterval(interval);
  }, [isPlaying]);

  const currentStage = SEQUENTIAL_AGENT_STAGES[activeIndex];

  return (
    <div className={cn("rounded-xl border border-rule-strong bg-surface overflow-hidden", className)}>
      {/* Minimal Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-rule bg-surface-elevated">
        <div className="flex items-center gap-2.5 text-xs font-mono text-ink-muted">
          <span
            className="w-2 h-2 rounded-full transition-colors duration-300"
            style={{ backgroundColor: currentStage.color === "#71717A" ? "#FF6363" : currentStage.color }}
          />
          <span>Sequential Orchestration</span>
          <span className="text-ink-faint">·</span>
          <span className="text-ink">Stage {currentStage.order} / 05</span>
        </div>

        <button
          type="button"
          onClick={() => setIsPlaying((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-sm border border-rule bg-canvas px-2.5 py-1 text-[11px] font-mono text-ink-muted hover:text-ink hover:border-rule-strong transition-colors cursor-pointer"
        >
          {isPlaying ? (
            <>
              <RefreshCwIcon className="w-3 h-3 text-coral" />
              <span>Auto-stepping</span>
            </>
          ) : (
            <>
              <PlayIcon className="w-3 h-3 text-coral" />
              <span>Play cycle</span>
            </>
          )}
        </button>
      </div>

      {/* Node Graph */}
      <div className="p-5 sm:p-8 space-y-6">
        <div className="relative grid grid-cols-1 sm:grid-cols-5 gap-3 sm:gap-4 items-center">
          {/* Animated Desktop Signal Track */}
          <svg
            viewBox="0 0 1000 16"
            preserveAspectRatio="none"
            className="hidden sm:block pointer-events-none absolute top-1/2 left-[8%] w-[84%] h-4 -translate-y-1/2"
            aria-hidden="true"
          >
            <line x1="0" y1="8" x2="1000" y2="8" stroke="var(--rule-strong)" strokeWidth="1" />
            <line
              x1="0"
              y1="8"
              x2={`${(activeIndex / (SEQUENTIAL_AGENT_STAGES.length - 1)) * 1000}`}
              y2="8"
              stroke="#FF6363"
              strokeWidth="1.5"
              className="transition-all duration-500"
            />
          </svg>

          {SEQUENTIAL_AGENT_STAGES.map((stage, index) => {
            const isActive = index === activeIndex;
            const isCompleted = index < activeIndex;
            const displayColor = stage.color === "#71717A" ? "#34D399" : stage.color;

            return (
              <button
                key={stage.role}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setActiveIndex(index);
                }}
                aria-pressed={isActive}
                className={cn(
                  "relative z-10 text-left rounded-lg border p-3.5 transition-all duration-200 cursor-pointer",
                  isActive
                    ? "bg-canvas border-coral/60"
                    : "bg-canvas/85 border-rule hover:border-rule-strong"
                )}
              >
                <div className="flex items-center justify-between mb-3">
                  <span
                    className={cn(
                      "w-7 h-7 rounded-sm border flex items-center justify-center transition-colors",
                      isActive
                        ? "border-rule-strong bg-surface-elevated text-ink"
                        : "border-rule bg-surface text-ink-muted"
                    )}
                  >
                    <StageIcon role={stage.role} color={displayColor} active={isActive} />
                  </span>
                  <span className="text-[10px] font-mono text-ink-faint">{stage.order}</span>
                </div>

                <p className="text-xs font-medium text-ink">{stage.title}</p>
                <p className="text-[11px] font-mono text-ink-muted mt-0.5">
                  {isActive ? "Active" : isCompleted ? "Passed" : "Queued"}
                </p>
              </button>
            );
          })}
        </div>

        {/* Focused Stage Context Strip */}
        <div className="rounded-lg border border-rule bg-canvas p-4 sm:p-5 grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
          <div className="md:col-span-5 space-y-1">
            <p className="text-[11px] font-mono text-ink-faint uppercase tracking-wider">
              {currentStage.codename} · {currentStage.title}
            </p>
            <p className="text-sm text-ink font-medium">{currentStage.summary}</p>
          </div>

          <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-md border border-rule bg-surface px-3.5 py-2.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-ink-faint">Receives</p>
              <p className="text-xs text-ink-muted mt-1">{currentStage.receives}</p>
            </div>
            <div className="rounded-md border border-rule bg-surface px-3.5 py-2.5">
              <p className="text-[10px] font-mono uppercase tracking-wider text-emerald flex items-center gap-1">
                <CheckCircleIcon className="w-3 h-3" />
                <span>Hands off</span>
              </p>
              <p className="text-xs text-ink mt-1">{currentStage.produces}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
