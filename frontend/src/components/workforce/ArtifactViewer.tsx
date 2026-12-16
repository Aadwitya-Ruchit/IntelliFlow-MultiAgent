"use client";

import React from "react";
import { TaskContextData, AgentRole } from "@/types/workforce";
import { Badge } from "@/components/ui/Badge";
import { CodeIcon, CloseIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

interface ArtifactViewerProps {
  task: TaskContextData;
  className?: string;
  onClose?: () => void;
}

export function ArtifactViewer({ task, className, onClose }: ArtifactViewerProps) {
  const getContributorBadge = (role: AgentRole) => {
    const roleColors: Record<AgentRole, string> = {
      planner: "text-[#0369A1] dark:text-[#38BDF8] bg-cyan-soft border-cyan/35",
      researcher: "text-coral bg-coral-soft border-coral-border",
      analyst: "text-[#047857] dark:text-[#34D399] bg-emerald-soft border-emerald/35",
      writer: "text-[#92400E] dark:text-[#FBBF24] bg-amber-soft border-amber/35",
      reviewer: "text-ink-muted bg-surface-elevated border-rule-strong",
    };

    return (
      <span className={cn("text-[10px] font-mono px-1.5 py-0.5 rounded-full border uppercase", roleColors[role])}>
        @{role}
      </span>
    );
  };

  const getSectionStatusBadge = (status: string) => {
    switch (status) {
      case "verified":
        return <Badge variant="success" size="sm" dot>Verified</Badge>;
      case "reviewing":
        return <Badge variant="info" size="sm" dot>In Review</Badge>;
      case "drafted":
        return <Badge variant="warning" size="sm">Drafted</Badge>;
      case "pending":
      default:
        return <Badge variant="neutral" size="sm">Pending</Badge>;
    }
  };

  return (
    <div
      className={cn(
        "rounded-xl border border-rule bg-surface flex flex-col min-h-0 overflow-hidden text-xs shadow-editorial",
        className
      )}
    >
      <div className="px-4 py-3 border-b border-rule bg-surface-elevated flex items-center justify-between">
        <div className="flex items-center gap-2">
          <CodeIcon className="w-4 h-4 text-coral" />
          <span className="font-semibold text-ink text-xs">
            Live Working Artifact
          </span>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] font-mono text-ink-muted">Markdown Output</span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close live artifact viewer"
              className="p-1 text-ink-muted hover:text-ink transition-colors cursor-pointer"
            >
              <CloseIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 font-sans leading-relaxed bg-canvas/40">
        <div className="pb-3 border-b border-rule">
          <h2 className="font-display text-base sm:text-lg text-ink">
            {task.draftArtifact.title}
          </h2>
          <span className="text-[10px] font-mono text-ink-muted mt-1 block">
            Compiled sequentially by IntelliFlow Five-Agent Engine
          </span>
        </div>

        {task.draftArtifact.sections.length === 0 ? (
          <div className="rounded-lg border border-rule bg-surface p-6 text-center text-xs text-ink-muted">
            Waiting for pipeline stages to compile sections…
          </div>
        ) : (
          <div className="space-y-3.5">
            {task.draftArtifact.sections.map((sec, idx) => (
              <div
                key={idx}
                className="p-4 rounded-lg border border-rule bg-surface space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-ink">
                    {sec.heading}
                  </h3>
                  <div className="flex items-center gap-2">
                    {getContributorBadge(sec.contributorRole)}
                    {getSectionStatusBadge(sec.status)}
                  </div>
                </div>

                <p className="text-xs text-ink-muted whitespace-pre-line leading-relaxed font-sans">
                  {sec.content}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
