"use client";

import React, { useRef, useEffect } from "react";
import { ActivityEvent, AgentRole } from "@/types/workforce";
import { TerminalIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

interface ActivityFeedProps {
  events: ActivityEvent[];
  className?: string;
  maxHeight?: string;
}

export function ActivityFeed({
  events,
  className,
  maxHeight = "h-56",
}: ActivityFeedProps) {
  const feedEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    feedEndRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
    });
  }, [events.length]);

  const roleTagColors: Record<AgentRole, string> = {
    planner: "text-[#0369A1] dark:text-[#38BDF8] bg-cyan-soft border-cyan/35",
    researcher: "text-coral bg-coral-soft border-coral-border",
    analyst: "text-[#047857] dark:text-[#34D399] bg-emerald-soft border-emerald/35",
    writer: "text-[#92400E] dark:text-[#FBBF24] bg-amber-soft border-amber/35",
    reviewer: "text-ink-muted bg-surface-elevated border-rule-strong",
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-rule bg-surface flex flex-col min-h-0 overflow-hidden",
        className
      )}
    >
      <div className="px-3.5 py-2.5 border-b border-rule flex items-center justify-between bg-surface-elevated">
        <div className="flex items-center gap-2">
          <TerminalIcon className="w-3.5 h-3.5 text-coral" />
          <span className="text-xs font-semibold text-ink">
            Workforce Activity Stream
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald if-pulse" />
          <span>Events ({events.length})</span>
        </div>
      </div>

      <div
        className={cn(
          "flex-1 overflow-y-auto p-3 space-y-1.5 font-mono text-xs text-ink bg-canvas/50",
          maxHeight
        )}
      >
        {events.length === 0 ? (
          <p className="text-xs text-ink-muted py-4 text-center font-sans">
            No execution events recorded yet.
          </p>
        ) : (
          events.map((event) => (
            <div
              key={event.id}
              className="flex items-start gap-2.5 py-1.5 px-2 rounded-md hover:bg-surface transition-colors leading-relaxed"
            >
              <span className="text-[11px] text-ink-faint shrink-0 select-none">
                {event.timestamp}
              </span>

              <span
                className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded-sm border uppercase tracking-wider font-semibold shrink-0 select-none",
                  roleTagColors[event.agentRole]
                )}
              >
                {event.agentRole}
              </span>

              <span className="text-xs text-ink font-sans flex-1">
                {event.message}
              </span>
            </div>
          ))
        )}
        <div ref={feedEndRef} />
      </div>
    </div>
  );
}
