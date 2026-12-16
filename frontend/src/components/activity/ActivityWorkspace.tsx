"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  ActivityIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ClockIcon,
  RefreshCwIcon,
  ChevronDownIcon,
} from "@/components/ui/Icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { listActivityFeed } from "@/lib/api";
import { ActivityItem, ExecutionStatus } from "@/types";
import { cn } from "@/lib/utils";

interface ActivityWorkspaceProps {
  refreshKey?: number;
}

export function ActivityWorkspace({ refreshKey = 0 }: ActivityWorkspaceProps) {
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filterStatus, setFilterStatus] = useState<"all" | "completed" | "running" | "failed" | "cancelled">("all");
  const [expandedActivityId, setExpandedActivityId] = useState<string | null>(null);

  const loadActivities = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const feed = await listActivityFeed(50);
      const mapped: ActivityItem[] = feed.map((item) => {
        const id = String(item.id ?? "");
        const rawStatus = String(item.status ?? "pending");
        const status: ExecutionStatus =
          rawStatus === "completed"
            ? "completed"
            : rawStatus === "failed"
            ? "failed"
            : rawStatus === "cancelled"
            ? "cancelled"
            : rawStatus === "in_progress" || rawStatus === "running"
            ? "running"
            : "idle";
        const execType: "direct_chat" | "workflow" =
          item.executionType === "direct_chat" ? "direct_chat" : "workflow";
        const createdAt = item.createdAt
          ? new Date(String(item.createdAt)).toLocaleTimeString([], { hour12: false })
          : "—";
        return {
          id,
          executionType: execType,
          conversationId: item.conversationId ?? null,
          workflowId: item.workflowId ?? undefined,
          timestamp: createdAt,
          workflowName: String(item.title ?? (execType === "direct_chat" ? "Direct Chat" : "Workflow Execution")),
          agentName: execType === "direct_chat" ? "Direct AI" : "5-Agent Engine",
          action: String(item.promptPreview ?? "Executed prompt"),
          status,
          duration: String(item.duration ?? "—"),
          tokensUsed: Number(item.tokensUsed ?? 0),
          events: Array.isArray(item.events) ? item.events : [],
          outputSummary:
            execType === "direct_chat"
              ? `Direct Chat (${String(item.intent ?? "general")}) · Status: ${rawStatus}`
              : `Multi-Agent Workflow · Status: ${rawStatus}${
                  item.details?.activeStage ? ` · Stage: ${String(item.details.activeStage)}` : ""
                }`,
          details: {
            id,
            executionType: execType,
            conversationId: item.conversationId ?? null,
            workflowId: item.workflowId ?? null,
            status: rawStatus,
            intent: item.intent ?? null,
            duration: item.duration,
            tokensUsed: item.tokensUsed,
            ...(item.details ?? {}),
          },
        };
      });
      setActivities(mapped);
      setExpandedActivityId((prev) =>
        prev && mapped.some((m) => m.id === prev) ? prev : mapped[0]?.id ?? null
      );
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not load execution activity history."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadActivities();
  }, [loadActivities, refreshKey]);

  const filteredActivities = activities.filter((act) => {
    if (filterStatus === "all") return true;
    return act.status === filterStatus;
  });

  const getStatusBadge = (status: ExecutionStatus) => {
    switch (status) {
      case "completed":
        return <Badge variant="success" size="sm" dot>Completed</Badge>;
      case "running":
        return <Badge variant="info" size="sm" dot>Running</Badge>;
      case "failed":
        return <Badge variant="error" size="sm" dot>Failed</Badge>;
      case "cancelled":
        return <Badge variant="warning" size="sm" dot>Cancelled</Badge>;
      default:
        return <Badge variant="neutral" size="sm">Pending</Badge>;
    }
  };

  const getStatusIcon = (status: ExecutionStatus) => {
    switch (status) {
      case "completed":
        return <CheckCircleIcon className="w-3.5 h-3.5 text-emerald" />;
      case "running":
        return <RefreshCwIcon className="w-3.5 h-3.5 text-cyan animate-spin" />;
      case "failed":
        return <AlertCircleIcon className="w-3.5 h-3.5 text-coral" />;
      case "cancelled":
        return <AlertCircleIcon className="w-3.5 h-3.5 text-amber" />;
      default:
        return <ClockIcon className="w-3.5 h-3.5 text-ink-faint" />;
    }
  };

  return (
    <div className="space-y-4 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rule">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <ActivityIcon className="w-5 h-5 text-coral" />
            <h1 className="text-lg font-bold tracking-tight text-ink">
              Execution &amp; Audit Stream
            </h1>
            <span className="text-xs font-mono text-ink-muted bg-surface px-2 py-0.5 rounded-full border border-rule">
              {activities.length} Recorded Runs
            </span>
          </div>
          <p className="text-xs text-ink-muted mt-1">
            Persisted Direct Chat and 5-Agent Workflow executions retrieved from GET /api/v1/activity.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-canvas p-1 rounded-md border border-rule text-xs">
            {(["all", "running", "completed", "failed", "cancelled"] as const).map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setFilterStatus(status)}
                className={cn(
                  "px-2.5 py-1 rounded-sm capitalize transition-colors font-medium text-xs cursor-pointer",
                  filterStatus === status
                    ? "bg-surface text-ink border border-rule shadow-sm"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {status}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadActivities()}
            disabled={loading}
            icon={<RefreshCwIcon className={cn("w-3.5 h-3.5", loading && "animate-spin")} />}
          >
            Refresh
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-coral-border bg-coral-soft px-4 py-3 text-xs text-coral"
        >
          {error}
        </div>
      )}

      <div className="rounded-xl border border-rule bg-surface divide-y divide-rule overflow-hidden shadow-sm">
        {loading ? (
          <div className="p-8 text-center text-xs text-ink-muted">
            Loading execution stream…
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="p-8 text-center space-y-1">
            <p className="text-sm font-medium text-ink">No matching workflow executions yet</p>
            <p className="text-xs text-ink-muted">
              Launch a mission from the Command Workspace to record your first audit entry.
            </p>
          </div>
        ) : (
          filteredActivities.map((act) => {
            const isExpanded = expandedActivityId === act.id;
            return (
              <div key={act.id} className="transition-colors">
                <button
                  type="button"
                  onClick={() => setExpandedActivityId(isExpanded ? null : act.id)}
                  className="w-full p-4 hover:bg-surface/80 cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-left"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="mt-0.5">{getStatusIcon(act.status)}</div>

                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap font-mono text-[11px]">
                        <span className="text-ink-faint">{act.timestamp}</span>
                        <span className="text-ink-faint">·</span>
                        <span className="font-semibold text-ink">
                          {act.workflowName}
                        </span>
                        <span className="text-ink-faint">·</span>
                        <span className="text-cyan">{act.agentName}</span>
                      </div>

                      <p className="text-xs text-ink-muted font-sans leading-relaxed line-clamp-2">
                        {act.action}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 shrink-0 self-end sm:self-center font-mono text-[11px] text-ink-muted">
                    {act.tokensUsed !== undefined && (
                      <span className="hidden md:inline">
                        {act.tokensUsed.toLocaleString()} tokens
                      </span>
                    )}
                    <span>{act.duration}</span>
                    {getStatusBadge(act.status)}
                    <ChevronDownIcon
                      className={cn(
                        "w-3.5 h-3.5 text-ink-faint transition-transform",
                        isExpanded && "rotate-180 text-ink"
                      )}
                    />
                  </div>
                </button>

                {isExpanded && (
                  <div className="px-4 py-3.5 bg-surface border-t border-rule text-xs font-mono space-y-2.5">
                    <div className="text-[10px] text-ink-faint uppercase">
                      Execution Summary &amp; Telemetry
                    </div>

                    <p className="text-xs text-ink font-sans leading-relaxed">
                      {act.outputSummary}
                    </p>

                    {act.events && act.events.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] text-ink-faint uppercase">
                          Persisted Timeline Events
                        </div>
                        <div className="rounded-lg bg-canvas border border-rule p-2.5 space-y-1.5 max-h-48 overflow-y-auto">
                          {act.events.map((ev, idx) => (
                            <div key={`${act.id}-ev-${idx}`} className="flex items-start gap-2 text-[11px] font-sans">
                              <span className="font-mono text-[10px] text-ink-faint shrink-0 mt-0.5">
                                {ev.timestamp || "—"}
                              </span>
                              {ev.agentName && (
                                <span className="font-mono text-[10px] text-cyan shrink-0 mt-0.5">
                                  [{ev.agentName}]
                                </span>
                              )}
                              <span className="text-ink-muted leading-snug">{ev.message}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {act.details && (
                      <div className="p-3 rounded-lg bg-canvas border border-rule text-[11px] text-ink overflow-x-auto">
                        <pre>{JSON.stringify(act.details, null, 2)}</pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
