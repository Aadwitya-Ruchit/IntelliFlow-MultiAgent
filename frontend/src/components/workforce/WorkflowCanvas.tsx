"use client";

import React from "react";
import { AgentRole, AgentWorkforceMember } from "@/types/workforce";
import { AgentWorkstation } from "./AgentWorkstation";
import { cn } from "@/lib/utils";

interface WorkflowCanvasProps {
  agents: Record<AgentRole, AgentWorkforceMember>;
  selectedAgentRole?: AgentRole;
  onSelectAgent?: (role: AgentRole) => void;
  className?: string;
}

const SEQUENTIAL_STAGES: Array<{
  role: AgentRole;
  stepLabel: string;
}> = [
  { role: "planner", stepLabel: "01 · Task Decomposition & Execution Plan" },
  { role: "researcher", stepLabel: "02 · Grounded Discovery & Source Ingestion" },
  { role: "analyst", stepLabel: "03 · Quantitative & Comparative Synthesis" },
  { role: "writer", stepLabel: "04 · Structured Artifact Compilation" },
  { role: "reviewer", stepLabel: "05 · Verification & Citation Audit" },
];

export function WorkflowCanvas({
  agents,
  selectedAgentRole,
  onSelectAgent,
  className,
}: WorkflowCanvasProps) {
  return (
    <div className={cn("relative space-y-2 max-w-2xl mx-auto", className)}>
      {SEQUENTIAL_STAGES.map((stage, idx) => {
        const agent = agents[stage.role];
        const nextAgent = idx < SEQUENTIAL_STAGES.length - 1 ? agents[SEQUENTIAL_STAGES[idx + 1].role] : null;
        const isHandoffComplete = agent.state === "completed";
        const isHandoffActive =
          agent.state === "completed" &&
          (nextAgent?.state === "working" || nextAgent?.state === "planning" || nextAgent?.state === "thinking");

        return (
          <React.Fragment key={stage.role}>
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-ink-muted flex items-center justify-between px-1">
                <span>{stage.stepLabel}</span>
                <span className="text-ink-faint">Sequential Stage</span>
              </div>

              <AgentWorkstation
                agent={agent}
                isSelected={selectedAgentRole === stage.role}
                onSelect={() => onSelectAgent?.(stage.role)}
              />
            </div>

            {idx < SEQUENTIAL_STAGES.length - 1 && (
              <div className="flex flex-col items-center py-1 select-none" aria-hidden="true">
                <div
                  className={cn(
                    "w-0.5 h-5 transition-colors duration-300",
                    isHandoffComplete ? "bg-emerald" : "bg-rule-strong"
                  )}
                />
                {isHandoffActive ? (
                  <span className="w-2 h-2 rounded-full bg-coral if-pulse -my-1" />
                ) : (
                  <div
                    className={cn(
                      "w-2 h-2 rotate-45 border-b border-r -mt-1.5",
                      isHandoffComplete ? "border-emerald" : "border-rule-strong"
                    )}
                  />
                )}
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}
