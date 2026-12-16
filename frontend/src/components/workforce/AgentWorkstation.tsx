"use client";

import React from "react";
import { AgentWorkforceMember } from "@/types/workforce";
import { AgentCharacter } from "./AgentCharacter";
import { Badge } from "@/components/ui/Badge";
import { TerminalIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

interface AgentWorkstationProps {
  agent: AgentWorkforceMember;
  isSelected?: boolean;
  onSelect?: () => void;
  className?: string;
}

export function AgentWorkstation({
  agent,
  isSelected = false,
  onSelect,
  className,
}: AgentWorkstationProps) {
  const isWorking = agent.state === "working" || agent.state === "planning" || agent.state === "thinking";
  const isCompleted = agent.state === "completed";
  const isFailed = agent.state === "failed";

  const getStatusBadge = () => {
    switch (agent.state) {
      case "completed":
        return (
          <Badge variant="success" size="sm" dot>
            Completed
          </Badge>
        );
      case "working":
        return (
          <Badge variant="accent" size="sm" dot>
            Working
          </Badge>
        );
      case "planning":
      case "thinking":
        return (
          <Badge variant="info" size="sm" dot>
            {agent.state}
          </Badge>
        );
      case "failed":
        return (
          <Badge variant="error" size="sm" dot>
            Failed
          </Badge>
        );
      case "waiting":
      case "idle":
      default:
        return (
          <Badge variant="neutral" size="sm">
            Waiting
          </Badge>
        );
    }
  };

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "group relative w-full rounded-xl border p-4 transition-all duration-200 cursor-pointer flex flex-col justify-between text-left",
        isWorking
          ? "border-coral/50 bg-surface shadow-editorial ring-1 ring-coral/25"
          : isCompleted
          ? "border-rule bg-surface hover:border-rule-strong"
          : isFailed
          ? "border-coral-border bg-coral-soft/40"
          : "border-rule bg-canvas/70 opacity-80 hover:opacity-100 hover:border-rule-strong",
        isSelected && "ring-2 ring-coral border-coral",
        className
      )}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AgentCharacter role={agent.role} state={agent.state} size="md" />

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-sm text-ink truncate">
                  {agent.name}
                </span>
                <span className="text-[10px] font-mono text-ink-muted bg-canvas px-1.5 py-0.5 rounded-sm border border-rule">
                  {agent.codename}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted font-mono capitalize mt-0.5">
                {agent.role}
              </p>
            </div>
          </div>

          <div className="shrink-0">{getStatusBadge()}</div>
        </div>

        <div className="mt-3 space-y-1">
          <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed font-sans">
            {agent.stateDescription}
          </p>
        </div>

        {agent.outputSnippet && (
          <div className="mt-3 p-2.5 rounded-lg bg-canvas border border-rule font-mono text-[11px] text-ink-muted space-y-1">
            <div className="flex items-center justify-between text-[10px] text-ink-faint uppercase">
              <span className="flex items-center gap-1">
                <TerminalIcon className="w-3 h-3" />
                Output Buffer
              </span>
              {agent.activeTool && (
                <span className="text-cyan font-mono">{agent.activeTool}</span>
              )}
            </div>
            <p className="text-ink line-clamp-2 leading-normal font-sans text-xs">
              {agent.outputSnippet}
            </p>
          </div>
        )}
      </div>

      <div className="mt-3.5 pt-3 border-t border-rule space-y-2 w-full">
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted">
            <span>Stage Progress</span>
            <span>{agent.progressPercent}%</span>
          </div>
          <div className="w-full h-1.5 bg-canvas-subtle rounded-full overflow-hidden">
            <div
              className={cn(
                "h-full transition-all duration-500",
                isCompleted
                  ? "bg-emerald"
                  : isFailed
                  ? "bg-coral"
                  : isWorking
                  ? "bg-cyan"
                  : "bg-ink-faint"
              )}
              style={{ width: `${agent.progressPercent}%` }}
            />
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] font-mono text-ink-muted pt-0.5">
          <span>{agent.tokensProcessed.toLocaleString()} tokens</span>
          {agent.latencyMs > 0 && <span>{agent.latencyMs}ms latency</span>}
        </div>
      </div>
    </button>
  );
}
