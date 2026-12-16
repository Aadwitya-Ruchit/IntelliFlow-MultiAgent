"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  WorkflowsIcon,
  CheckCircleIcon,
  AlertCircleIcon,
  ClockIcon,
  RefreshCwIcon,
  TerminalIcon,
  ArrowRightIcon,
} from "@/components/ui/Icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { WorkflowCanvas } from "@/components/workforce/WorkflowCanvas";
import { ActivityFeed } from "@/components/workforce/ActivityFeed";
import { ArtifactViewer } from "@/components/workforce/ArtifactViewer";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import { listRecentWorkflows, getWorkflow, getWorkflowArtifacts } from "@/lib/api";
import { extractFinalResponse } from "@/lib/chatWorkflow.mjs";
import {
  AgentRole,
  AgentWorkforceMember,
  WorkflowArtifactsResponse,
  WorkflowStatusResponse,
} from "@/types/workforce";
import { cn } from "@/lib/utils";

interface RecentWorkflowSummary {
  id: string;
  title: string;
  goalPrompt: string;
  status: string;
  activeStage: string;
  elapsedTime: string;
  totalTokens: number;
  confidenceScore: number;
  createdAt: string | null;
}

interface WorkflowWorkspaceProps {
  initialWorkflowId?: string;
  onGoToChat?: () => void;
  refreshKey?: number;
}

const DEFAULT_PIPELINE_ROLES: Array<{
  role: AgentRole;
  name: string;
  codename: string;
  specialty: string;
}> = [
  { role: "planner", name: "Architect", codename: "PL-01", specialty: "Task Decomposition" },
  { role: "researcher", name: "Scout", codename: "RS-02", specialty: "Evidence Gathering" },
  { role: "analyst", name: "Synthesizer", codename: "AN-03", specialty: "Comparative Analysis" },
  { role: "writer", name: "Scribe", codename: "WR-04", specialty: "Report Compilation" },
  { role: "reviewer", name: "Validator", codename: "RV-05", specialty: "Verification Audit" },
];

function buildAgentsMap(detail: WorkflowStatusResponse): Record<AgentRole, AgentWorkforceMember> {
  const result = {} as Record<AgentRole, AgentWorkforceMember>;
  for (const spec of DEFAULT_PIPELINE_ROLES) {
    const actual = detail.agents?.[spec.role];
    result[spec.role] = actual ?? {
      id: `agent-${spec.role}`,
      role: spec.role,
      name: spec.name,
      codename: spec.codename,
      specialty: spec.specialty,
      state: "idle",
      stateDescription: "No stage telemetry recorded for this run.",
      progressPercent: 0,
      tokensProcessed: 0,
      latencyMs: 0,
      avatarVariant: spec.role,
    };
  }
  return result;
}

export function WorkflowWorkspace({
  initialWorkflowId,
  onGoToChat,
  refreshKey = 0,
}: WorkflowWorkspaceProps) {
  const [recentWorkflows, setRecentWorkflows] = useState<RecentWorkflowSummary[]>([]);
  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string>(initialWorkflowId || "");
  const selectedWorkflowIdRef = React.useRef<string>(initialWorkflowId || "");
  const [selectedDetail, setSelectedDetail] = useState<WorkflowStatusResponse | null>(null);
  const [selectedArtifacts, setSelectedArtifacts] = useState<WorkflowArtifactsResponse | null>(null);
  const [selectedAgentRole, setSelectedAgentRole] = useState<AgentRole>("planner");
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState("");
  const [activeSubTab, setActiveSubTab] = useState<"pipeline" | "output" | "logs">("pipeline");

  useEffect(() => {
    selectedWorkflowIdRef.current = selectedWorkflowId;
  }, [selectedWorkflowId]);

  const loadDetail = useCallback(async (workflowId: string) => {
    if (!workflowId) {
      setSelectedDetail(null);
      setSelectedArtifacts(null);
      return;
    }

    setLoadingDetail(true);
    setError("");
    try {
      const [detailRes, artifactsRes] = await Promise.all([
        getWorkflow(workflowId),
        getWorkflowArtifacts(workflowId).catch(() => null),
      ]);
      setSelectedDetail(detailRes);
      setSelectedArtifacts(artifactsRes);
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not load workflow execution details."
      );
      setSelectedDetail(null);
      setSelectedArtifacts(null);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const loadWorkflowList = useCallback(async () => {
    setLoadingList(true);
    setError("");
    try {
      const rows = await listRecentWorkflows(20);
      const mapped: RecentWorkflowSummary[] = rows.map((row) => ({
        id: String(row.id ?? ""),
        title: String(row.title ?? "Untitled Workflow"),
        goalPrompt: String(row.goalPrompt ?? ""),
        status: String(row.status ?? "idle"),
        activeStage: String(row.activeStage ?? ""),
        elapsedTime: String(row.elapsedTime ?? "00m 00s"),
        totalTokens: Number(row.totalTokens ?? 0),
        confidenceScore: Number(row.confidenceScore ?? 0),
        createdAt: row.createdAt ? String(row.createdAt) : null,
      }));
      setRecentWorkflows(mapped);

      if (mapped.length > 0) {
        const currentSelected = selectedWorkflowIdRef.current;
        const targetId =
          currentSelected && mapped.some((w) => w.id === currentSelected) && refreshKey === 0
            ? currentSelected
            : mapped[0].id;
        setSelectedWorkflowId(targetId);
        await loadDetail(targetId);
      } else {
        setSelectedWorkflowId("");
        setSelectedDetail(null);
        setSelectedArtifacts(null);
      }
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : "Could not load workflows from backend."
      );
    } finally {
      setLoadingList(false);
    }
  }, [loadDetail, refreshKey]);

  useEffect(() => {
    void loadWorkflowList();
  }, [loadWorkflowList]);

  const handleSelectWorkflow = async (wfId: string) => {
    setSelectedWorkflowId(wfId);
    await loadDetail(wfId);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return <Badge variant="success" size="sm" dot>Completed</Badge>;
      case "in_progress":
      case "running":
        return <Badge variant="info" size="sm" dot>In Progress</Badge>;
      case "failed":
        return <Badge variant="error" size="sm" dot>Failed</Badge>;
      default:
        return <Badge variant="neutral" size="sm">{status}</Badge>;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "completed":
        return <CheckCircleIcon className="w-3.5 h-3.5 text-emerald shrink-0" />;
      case "in_progress":
      case "running":
        return <RefreshCwIcon className="w-3.5 h-3.5 text-cyan animate-spin shrink-0" />;
      case "failed":
        return <AlertCircleIcon className="w-3.5 h-3.5 text-coral shrink-0" />;
      default:
        return <ClockIcon className="w-3.5 h-3.5 text-ink-faint shrink-0" />;
    }
  };

  const agentsMap = selectedDetail ? buildAgentsMap(selectedDetail) : null;
  const selectedAgent = agentsMap ? agentsMap[selectedAgentRole] : null;
  const extractedOutput = selectedDetail
    ? extractFinalResponse(selectedDetail, selectedArtifacts)
    : null;

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rule">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-lg bg-cyan-soft border border-cyan/30 text-cyan shrink-0">
            <WorkflowsIcon className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-ink">
              Five-Agent Workflow Inspector
            </h1>
            <p className="text-xs text-ink-muted mt-0.5">
              Inspect multi-agent workflows (Planner → Researcher → Analyst → Writer → Reviewer), logs, and artifacts. Direct Chat exchanges appear in Chat History &amp; Activity Log.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => void loadWorkflowList()}
            disabled={loadingList || loadingDetail}
            icon={<RefreshCwIcon className={cn("w-3.5 h-3.5", (loadingList || loadingDetail) && "animate-spin")} />}
          >
            Refresh
          </Button>
          {onGoToChat && (
            <Button
              variant="primary"
              size="sm"
              onClick={onGoToChat}
              icon={<ArrowRightIcon className="w-3.5 h-3.5" />}
            >
              Ask in Chat
            </Button>
          )}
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

      {loadingList ? (
        <div className="rounded-xl border border-rule bg-surface p-10 text-center text-xs text-ink-muted">
          Loading recorded workflows…
        </div>
      ) : recentWorkflows.length === 0 ? (
        <div className="rounded-2xl border border-rule bg-surface p-8 sm:p-10 text-center space-y-4 shadow-sm">
          <div className="mx-auto w-10 h-10 rounded-xl bg-coral-soft border border-coral-border text-coral flex items-center justify-center">
            <WorkflowsIcon className="w-5 h-5" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-xl font-bold tracking-tight text-ink">No workflow executions recorded yet</h2>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              Send a prompt in the Chat workspace to execute the five-agent pipeline. Recorded runs and their stage telemetry will appear here for inspection.
            </p>
          </div>
          {onGoToChat && (
            <div>
              <Button variant="primary" size="md" onClick={onGoToChat}>
                Go to Chat
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left Column: Persisted Workflow History */}
          <div className="lg:col-span-4 rounded-xl border border-rule bg-surface flex flex-col overflow-hidden shadow-sm">
            <div className="px-4 py-2.5 border-b border-rule bg-surface-elevated flex items-center justify-between text-[11px] font-mono uppercase tracking-wider text-ink-muted">
              <span>Recorded Runs ({recentWorkflows.length})</span>
            </div>

            <div className="divide-y divide-rule max-h-[560px] overflow-y-auto">
              {recentWorkflows.map((wf) => {
                const isSelected = wf.id === selectedWorkflowId;
                return (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => void handleSelectWorkflow(wf.id)}
                    className={cn(
                      "w-full p-3.5 text-left transition-colors cursor-pointer space-y-2 border-l-2",
                      isSelected
                        ? "bg-surface-elevated border-l-coral"
                        : "hover:bg-surface-elevated/60 border-l-transparent"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <div className="mt-0.5">{getStatusIcon(wf.status)}</div>
                        <span className="text-xs font-semibold text-ink line-clamp-1">
                          {wf.title}
                        </span>
                      </div>
                      {getStatusBadge(wf.status)}
                    </div>

                    <p className="text-[11px] text-ink-muted line-clamp-2 leading-snug">
                      {wf.goalPrompt}
                    </p>

                    <div className="flex items-center justify-between text-[10px] font-mono text-ink-faint">
                      <span>{wf.elapsedTime} · {wf.totalTokens.toLocaleString()} tok</span>
                      <span>
                        {wf.createdAt ? new Date(wf.createdAt).toLocaleDateString() : wf.id}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column: Selected Workflow Full Inspection */}
          <div className="lg:col-span-8 space-y-4">
            {loadingDetail ? (
              <div className="rounded-xl border border-rule bg-surface p-10 text-center text-xs text-ink-muted">
                Loading execution graph and artifacts…
              </div>
            ) : selectedDetail ? (
              <>
                {/* Selected Workflow Summary Banner */}
                <div className="rounded-xl border border-rule bg-surface p-4 sm:p-5 space-y-3 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {getStatusBadge(selectedDetail.status)}
                        <span className="font-mono text-[11px] text-ink-muted">
                          {selectedDetail.activeStage}
                        </span>
                      </div>
                      <h2 className="text-lg sm:text-xl font-semibold tracking-tight text-ink">
                        {selectedDetail.title}
                      </h2>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        <strong className="text-ink">Objective:</strong> {selectedDetail.objective}
                      </p>
                      {selectedDetail.status === "failed" && (() => {
                        const failedMember = Object.values(selectedDetail.agents || {}).find(
                          (a) => a && a.state === "failed"
                        );
                        const lastEvent = [...(selectedDetail.activityEvents || [])]
                          .reverse()
                          .find((ev) => ev?.message);
                        const reason = failedMember?.stateDescription || lastEvent?.message;
                        return reason ? (
                          <div className="rounded-lg border border-coral-border bg-coral-soft px-3 py-2 text-xs text-coral mt-2">
                            <strong className="font-semibold">{selectedDetail.activeStage}:</strong>{" "}
                            {reason}
                          </div>
                        ) : null;
                      })()}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-rule text-[11px] font-mono text-ink-muted">
                    <div className="flex flex-wrap items-center gap-3">
                      <span>ID: {selectedDetail.id}</span>
                      <span>·</span>
                      <span>Duration: {selectedDetail.elapsedTime}</span>
                      <span>·</span>
                      <span>Tokens: {selectedDetail.totalTokens.toLocaleString()}</span>
                      <span>·</span>
                      <span>Confidence: {selectedDetail.confidenceScore}%</span>
                    </div>

                    {/* Sub-view Switcher */}
                    <div className="inline-flex items-center gap-1 rounded-md border border-rule bg-canvas p-0.5 font-sans">
                      {(
                        [
                          { id: "pipeline", label: "5-Agent Pipeline" },
                          { id: "output", label: "Final Output & Artifacts" },
                          { id: "logs", label: "Execution Logs" },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setActiveSubTab(tab.id)}
                          className={cn(
                            "px-2.5 py-1 rounded-sm text-[11px] font-medium transition-colors cursor-pointer",
                            activeSubTab === tab.id
                              ? "bg-surface text-ink border border-rule shadow-sm"
                              : "text-ink-muted hover:text-ink"
                          )}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {activeSubTab === "pipeline" && agentsMap && (
                  <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                    <div className="xl:col-span-7 rounded-xl border border-rule bg-surface p-4 sm:p-5 shadow-sm">
                      <WorkflowCanvas
                        agents={agentsMap}
                        selectedAgentRole={selectedAgentRole}
                        onSelectAgent={setSelectedAgentRole}
                      />
                    </div>

                    <div className="xl:col-span-5 rounded-xl border border-rule bg-surface p-4 space-y-3 shadow-sm">
                      <div className="flex items-center justify-between pb-2 border-b border-rule">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                          <TerminalIcon className="w-3.5 h-3.5 text-coral" />
                          <span>Stage Inspector</span>
                        </div>
                        {selectedAgent && (
                          <span className="font-mono text-[10px] text-ink-muted">
                            {selectedAgent.codename}
                          </span>
                        )}
                      </div>

                      {selectedAgent && (
                        <div className="space-y-3 text-xs">
                          <div>
                            <p className="font-semibold text-ink">
                              {selectedAgent.name}{" "}
                              <span className="font-mono text-[11px] text-ink-muted capitalize">
                                ({selectedAgent.role})
                              </span>
                            </p>
                            <p className="text-ink-muted mt-1 leading-relaxed">
                              {selectedAgent.stateDescription}
                            </p>
                          </div>

                          <div className="grid grid-cols-2 gap-2 font-mono text-[11px]">
                            <div className="rounded-lg border border-rule bg-canvas p-2.5">
                              <span className="text-[10px] uppercase text-ink-faint block">
                                Tokens
                              </span>
                              <span className="font-semibold text-ink">
                                {selectedAgent.tokensProcessed.toLocaleString()}
                              </span>
                            </div>
                            <div className="rounded-lg border border-rule bg-canvas p-2.5">
                              <span className="text-[10px] uppercase text-ink-faint block">
                                Latency
                              </span>
                              <span className="font-semibold text-ink">
                                {selectedAgent.latencyMs}ms
                              </span>
                            </div>
                          </div>

                          {selectedAgent.outputSnippet && (
                            <div className="space-y-1">
                              <span className="font-mono text-[10px] uppercase text-ink-faint block">
                                Stage Output Snippet
                              </span>
                              <div className="rounded-lg border border-rule bg-canvas p-3 text-xs text-ink leading-relaxed">
                                {selectedAgent.outputSnippet}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {activeSubTab === "output" && (
                  <div className="space-y-4">
                    {extractedOutput?.hasAnswer ? (
                      <div className="rounded-xl border border-rule bg-surface p-5 space-y-3 shadow-sm">
                        <div className="flex items-center justify-between pb-2 border-b border-rule">
                          <h3 className="text-sm font-semibold text-ink">
                            {extractedOutput.title || "Final Workflow Output"}
                          </h3>
                          <Badge
                            variant={extractedOutput.isVerified ? "success" : "warning"}
                            size="sm"
                            dot
                          >
                            {extractedOutput.isVerified ? "Verified" : "Draft · Unverified"}
                          </Badge>
                        </div>
                        <MarkdownRenderer content={extractedOutput.markdown} />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-rule bg-surface p-6 text-xs text-ink-muted text-center">
                        No compiled final output is stored for this run.
                      </div>
                    )}

                    <ArtifactViewer
                      task={{
                        id: selectedDetail.id,
                        title: selectedDetail.title,
                        objective: selectedDetail.objective,
                        status: selectedDetail.status,
                        activeStage: selectedDetail.activeStage,
                        elapsedTime: selectedDetail.elapsedTime,
                        totalTokens: selectedDetail.totalTokens,
                        confidenceScore: selectedDetail.confidenceScore,
                        draftArtifact: selectedDetail.draftArtifact,
                      }}
                    />
                  </div>
                )}

                {activeSubTab === "logs" && (
                  <ActivityFeed
                    events={selectedDetail.activityEvents ?? []}
                    maxHeight="max-h-[480px]"
                  />
                )}
              </>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
