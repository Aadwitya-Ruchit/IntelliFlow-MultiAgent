"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AgentRole,
  ConversationDetailResponse,
  ConversationSummary,
  WorkflowArtifactsResponse,
  WorkflowStatusResponse,
} from "@/types/workforce";
import { useWorkflowRunner } from "@/lib/useWorkflowRunner";
import {
  getConversation,
  listConversations,
  recordCancelledChat,
} from "@/lib/api";
import { extractFinalResponse } from "@/lib/chatWorkflow.mjs";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";
import { ArtifactViewer } from "@/components/workforce/ArtifactViewer";
import { ActivityFeed } from "@/components/workforce/ActivityFeed";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  CopyIcon,
  DownloadIcon,
  RefreshCwIcon,
  SendIcon,
  SparklesIcon,
} from "@/components/ui/Icons";
import type { ExtractedFinalResponse } from "@/lib/chatWorkflow.mjs";
import { cn } from "@/lib/utils";

const SUGGESTED_PROMPTS = [
  {
    label: "Research trade-offs",
    hint: "Compare RAG architectures",
    prompt: "Research retrieval-augmented generation architectures and summarize key design trade-offs.",
  },
  {
    label: "Analyze metrics",
    hint: "Latency, tokens & failures",
    prompt: "Analyze how to evaluate multi-agent workflow latency, token usage, and failure rates.",
  },
  {
    label: "Review architecture",
    hint: "FastAPI + Next.js security",
    prompt: "Outline a security and reliability code review checklist for a FastAPI + Next.js web application.",
  },
  {
    label: "Plan implementation",
    hint: "API observability & audit logs",
    prompt: "Create a step-by-step implementation plan for adding observability and audit logging to an API service.",
  },
];

const AGENT_PIPELINE_ORDER: Array<{ role: AgentRole; label: string; accent: string }> = [
  { role: "planner", label: "Planner", accent: "#38BDF8" },
  { role: "researcher", label: "Researcher", accent: "#FF6363" },
  { role: "analyst", label: "Analyst", accent: "#34D399" },
  { role: "writer", label: "Writer", accent: "#FBBF24" },
  { role: "reviewer", label: "Reviewer", accent: "#52525B" },
];

interface ChatTurn {
  id: string;
  prompt: string;
  createdAt: string;
  status: "running" | "completed" | "failed" | "missing_output";
  mode?: "direct_chat" | "workflow";
  tokensUsed?: number;
  latencyMs?: number;
  workflowResponse: WorkflowStatusResponse | null;
  artifactsResponse: WorkflowArtifactsResponse | null;
  extracted: ExtractedFinalResponse | null;
  errorMessage?: string;
}

function downloadMarkdownFile(filenameBase: string, markdown: string) {
  const safeName =
    filenameBase
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 48) || "intelliflow-output";
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safeName}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

const ACTIVE_CONV_STORAGE_KEY = "intelliflow-active-conversation-id";

function hydrateTurnsFromConversation(detail: ConversationDetailResponse): ChatTurn[] {
  const hydrated: ChatTurn[] = [];
  const msgs = detail.messages || [];

  for (let i = 0; i < msgs.length; i += 1) {
    const msg = msgs[i];
    if (msg.role !== "user") continue;

    const nextMsg = msgs[i + 1]?.role === "assistant" ? msgs[i + 1] : null;
    if (nextMsg) i += 1;

    const createdLabel = msg.createdAt
      ? new Date(msg.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      : "";

    if (!nextMsg) {
      hydrated.push({
        id: msg.id,
        prompt: msg.content,
        createdAt: createdLabel,
        status: msg.status === "cancelled" ? "failed" : "missing_output",
        workflowResponse: null,
        artifactsResponse: null,
        extracted: null,
        errorMessage:
          msg.status === "cancelled"
            ? "Request cancelled before completion."
            : "No assistant response recorded.",
      });
      continue;
    }

    const mode: "direct_chat" | "workflow" =
      nextMsg.executionMode === "workflow" ? "workflow" : "direct_chat";
    const wf = nextMsg.workflow ?? null;
    const artifacts = Array.isArray(nextMsg.artifacts) ? nextMsg.artifacts : [];
    const artifactsResponse: WorkflowArtifactsResponse | null =
      wf && artifacts.length > 0
        ? { workflowId: wf.id, artifacts, count: artifacts.length }
        : null;

    if (nextMsg.status === "failed" || nextMsg.status === "cancelled" || wf?.status === "failed") {
      hydrated.push({
        id: nextMsg.id,
        prompt: msg.content,
        createdAt: createdLabel,
        status: "failed",
        mode,
        tokensUsed: nextMsg.tokensUsed,
        latencyMs: nextMsg.latencyMs,
        workflowResponse: wf,
        artifactsResponse,
        extracted: null,
        errorMessage:
          nextMsg.errorMessage ||
          (nextMsg.status === "cancelled"
            ? "Request cancelled before completion."
            : "Workflow execution failed."),
      });
      continue;
    }

    const extracted: ExtractedFinalResponse =
      mode === "workflow" && wf
        ? extractFinalResponse(wf, artifactsResponse)
        : {
            hasAnswer: Boolean((nextMsg.content || "").trim()),
            title: String(nextMsg.metadata?.title || msg.content.slice(0, 72)),
            markdown: (nextMsg.content || "").trim(),
            sections: [],
            artifacts: [],
            isVerified: false,
            confidenceScore: 0,
          };

    hydrated.push({
      id: nextMsg.id,
      prompt: msg.content,
      createdAt: createdLabel,
      status: extracted.hasAnswer ? "completed" : "missing_output",
      mode,
      tokensUsed: nextMsg.tokensUsed,
      latencyMs: nextMsg.latencyMs,
      workflowResponse: wf,
      artifactsResponse,
      extracted,
    });
  }

  return hydrated;
}

interface CommandWorkspaceProps {
  onInspectInWorkflows?: () => void;
  onHistoryUpdated?: () => void;
}

export function CommandWorkspace({
  onInspectInWorkflows,
  onHistoryUpdated,
}: CommandWorkspaceProps) {
  const [promptInput, setPromptInput] = useState("");
  const [executionMode, setExecutionMode] = useState<"autonomous" | "step-by-step">("autonomous");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [recentConversations, setRecentConversations] = useState<ConversationSummary[]>([]);
  const [showHistoryMenu, setShowHistoryMenu] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [expandedDetailsIds, setExpandedDetailsIds] = useState<Record<string, boolean>>({});
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const submittingLockRef = useRef(false);

  const {
    isRunning,
    agents,
    taskContext,
    statusLabel,
    startTask,
    resetTask,
  } = useWorkflowRunner();

  const refreshConversationList = useCallback(async () => {
    try {
      const list = await listConversations(20);
      setRecentConversations(list);
    } catch {
      // Non-fatal if history endpoint is temporarily unavailable
    }
  }, []);

  const loadPersistedConversation = useCallback(async (targetId: string) => {
    setLoadingHistory(true);
    try {
      const detail = await getConversation(targetId);
      setConversationId(detail.id);
      setTurns(hydrateTurnsFromConversation(detail));
      setShowHistoryMenu(false);
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(ACTIVE_CONV_STORAGE_KEY, detail.id);
      }
    } catch {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(ACTIVE_CONV_STORAGE_KEY);
      }
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    void refreshConversationList();
    if (typeof window !== "undefined") {
      const savedConvId = window.sessionStorage.getItem(ACTIVE_CONV_STORAGE_KEY);
      if (savedConvId) {
        void loadPersistedConversation(savedConvId);
      }
    }
  }, [loadPersistedConversation, refreshConversationList]);

  useEffect(() => {
    if (turns.length === 0) return;
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    threadEndRef.current?.scrollIntoView({
      behavior: prefersReduced ? "auto" : "smooth",
    });
  }, [turns.length]);

  const executePromptTurn = async (rawPrompt: string, existingTurnId?: string) => {
    const cleanPrompt = rawPrompt.trim();
    if (!cleanPrompt || submittingLockRef.current || isRunning) return;

    submittingLockRef.current = true;
    const turnId = existingTurnId ?? `turn-${Date.now()}`;
    const createdAt = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    if (existingTurnId) {
      setTurns((prev) =>
        prev.map((turn) =>
          turn.id === existingTurnId
            ? {
                ...turn,
                status: "running",
                errorMessage: undefined,
                workflowResponse: null,
                artifactsResponse: null,
                extracted: null,
              }
            : turn
        )
      );
    } else {
      setPromptInput("");
      setTurns((prev) => [
        ...prev,
        {
          id: turnId,
          prompt: cleanPrompt,
          createdAt,
          status: "running",
          workflowResponse: null,
          artifactsResponse: null,
          extracted: null,
        },
      ]);
    }

    try {
      const result = await startTask(cleanPrompt, executionMode, undefined, conversationId);

      if (result.conversationId) {
        setConversationId(result.conversationId);
        if (typeof window !== "undefined") {
          window.sessionStorage.setItem(ACTIVE_CONV_STORAGE_KEY, result.conversationId);
        }
      }

      if (result.cancelled) {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === turnId && turn.status === "running"
              ? {
                  ...turn,
                  status: "failed",
                  workflowResponse: null,
                  artifactsResponse: null,
                  extracted: null,
                  errorMessage:
                    result.errorMessage ||
                    "Request cancelled before completion. Retry to run again.",
                }
              : turn
          )
        );
        void refreshConversationList();
        onHistoryUpdated?.();
        return;
      }

      if (result.errorMessage || result.workflowResponse?.status === "failed") {
        setTurns((prev) =>
          prev.map((turn) =>
            turn.id === turnId
              ? {
                  ...turn,
                  status: "failed",
                  mode: result.mode,
                  tokensUsed: result.tokensUsed,
                  latencyMs: result.latencyMs,
                  workflowResponse: result.workflowResponse,
                  artifactsResponse: result.artifactsResponse,
                  extracted: result.extracted,
                  errorMessage: result.errorMessage || "Workflow execution failed.",
                }
              : turn
          )
        );
        void refreshConversationList();
        onHistoryUpdated?.();
        return;
      }

      const hasAnswer = Boolean(result.extracted?.hasAnswer);
      setTurns((prev) =>
        prev.map((turn) =>
          turn.id === turnId
            ? {
                ...turn,
                status: hasAnswer ? "completed" : "missing_output",
                mode: result.mode,
                tokensUsed: result.tokensUsed,
                latencyMs: result.latencyMs,
                workflowResponse: result.workflowResponse,
                artifactsResponse: result.artifactsResponse,
                extracted: result.extracted,
                errorMessage: hasAnswer
                  ? undefined
                  : "The workflow completed without returning a generated answer.",
              }
            : turn
        )
      );
      void refreshConversationList();
      onHistoryUpdated?.();
    } finally {
      submittingLockRef.current = false;
    }
  };

  const handleComposerSubmit = (event?: React.FormEvent) => {
    event?.preventDefault();
    void executePromptTurn(promptInput);
  };

  const handleSuggestedPromptClick = (suggestedPrompt: string) => {
    setPromptInput(suggestedPrompt);
    textareaRef.current?.focus();
  };

  const handleCancelActiveRequest = (turnId: string) => {
    const activeTurn = turns.find((t) => t.id === turnId);
    resetTask();
    submittingLockRef.current = false;
    setTurns((prev) =>
      prev.map((turn) =>
        turn.id === turnId
          ? {
              ...turn,
              status: "failed",
              workflowResponse: null,
              artifactsResponse: null,
              extracted: null,
              errorMessage: "Request cancelled before completion. Retry to run again.",
            }
          : turn
      )
    );
    if (activeTurn) {
      void recordCancelledChat({
        message: activeTurn.prompt,
        executionMode,
        conversationId,
      })
        .then((res) => {
          setConversationId(res.conversationId);
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem(ACTIVE_CONV_STORAGE_KEY, res.conversationId);
          }
          void refreshConversationList();
          onHistoryUpdated?.();
        })
        .catch(() => {
          // Best-effort cancellation audit logging
        });
    }
  };

  const handleEditPromptFromTurn = (promptText: string) => {
    setPromptInput(promptText);
    textareaRef.current?.focus();
  };

  const handleNewChat = () => {
    if (isRunning) {
      resetTask();
      submittingLockRef.current = false;
    } else {
      resetTask();
    }
    setTurns([]);
    setConversationId(null);
    setShowHistoryMenu(false);
    setExpandedDetailsIds({});
    setPromptInput("");
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(ACTIVE_CONV_STORAGE_KEY);
    }
    textareaRef.current?.focus();
  };

  const handleCopyResponse = async (turnId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTurnId(turnId);
      setTimeout(() => setCopiedTurnId((cur) => (cur === turnId ? null : cur)), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const toggleExecutionDetails = (turnId: string) => {
    setExpandedDetailsIds((prev) => ({
      ...prev,
      [turnId]: !prev[turnId],
    }));
  };

  const renderComposer = (compact = false) => (
    <form
      onSubmit={handleComposerSubmit}
      className={cn(
        "rounded-2xl border border-rule-strong bg-surface shadow-editorial transition-colors focus-within:border-coral overflow-hidden",
        compact ? "p-3 sm:p-4" : "p-4 sm:p-5"
      )}
    >
      <textarea
        ref={textareaRef}
        value={promptInput}
        onChange={(e) => setPromptInput(e.target.value)}
        placeholder="Ask IntelliFlow to research, analyze, write, code or automate your work..."
        aria-label="Message IntelliFlow"
        rows={compact ? 2 : 4}
        disabled={isRunning}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            handleComposerSubmit();
          }
        }}
        className="w-full bg-transparent text-sm sm:text-[15px] text-ink placeholder:text-ink-faint resize-none border-0 focus:ring-0 focus:outline-none leading-relaxed disabled:opacity-60"
      />

      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 mt-2 border-t border-rule text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 rounded-lg border border-rule bg-canvas p-0.5">
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setExecutionMode("autonomous")}
              className={cn(
                "px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer disabled:opacity-50",
                executionMode === "autonomous"
                  ? "bg-coral text-white font-medium"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              Autonomous
            </button>
            <button
              type="button"
              disabled={isRunning}
              onClick={() => setExecutionMode("step-by-step")}
              className={cn(
                "px-2.5 py-1 rounded-md text-[11px] transition-colors cursor-pointer disabled:opacity-50",
                executionMode === "step-by-step"
                  ? "bg-coral text-white font-medium"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              Step-by-Step
            </button>
          </div>

          <span className="hidden sm:inline text-[11px] text-ink-faint">
            Enter to send · Shift + Enter for new line
          </span>
        </div>

        <Button
          type="submit"
          variant="primary"
          size={compact ? "sm" : "md"}
          disabled={!promptInput.trim() || isRunning}
          icon={
            isRunning ? (
              <RefreshCwIcon className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <SendIcon className="w-3.5 h-3.5" />
            )
          }
        >
          {isRunning ? "Thinking…" : "Send"}
        </Button>
      </div>
    </form>
  );

  const renderHistoryControls = () =>
    recentConversations.length > 0 ? (
      <div className="relative">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setShowHistoryMenu((prev) => !prev)}
          disabled={loadingHistory}
        >
          {loadingHistory ? "Loading…" : `History (${recentConversations.length})`}
        </Button>

        {showHistoryMenu && (
          <div className="absolute right-0 mt-2 w-72 sm:w-80 rounded-xl border border-rule-strong bg-surface p-1.5 z-30 shadow-editorial-lg space-y-1 max-h-80 overflow-y-auto">
            <div className="px-2.5 py-1.5 text-[10px] font-mono uppercase tracking-wider text-ink-faint border-b border-rule">
              Saved Conversations
            </div>
            {recentConversations.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => void loadPersistedConversation(conv.id)}
                className={cn(
                  "w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer space-y-0.5",
                  conv.id === conversationId
                    ? "bg-surface-elevated border border-rule"
                    : "hover:bg-surface-elevated/70"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-ink truncate">{conv.title}</span>
                  <span className="text-[10px] font-mono text-ink-faint shrink-0">
                    {conv.lastMode === "workflow" ? "Workflow" : "Chat"}
                  </span>
                </div>
                {conv.lastPreview && (
                  <p className="text-[11px] text-ink-muted truncate">{conv.lastPreview}</p>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    ) : null;

  return (
    <div className="flex flex-col min-h-[calc(100vh-8rem)] max-w-3xl mx-auto">
      {turns.length === 0 ? (
        /* ── Initial Chat Screen ───────────────────────────── */
        <div className="flex-1 flex flex-col justify-center py-6 sm:py-8 space-y-6 animate-in-subtle">
          {recentConversations.length > 0 && (
            <div className="flex justify-end">{renderHistoryControls()}</div>
          )}

          <div className="text-center space-y-2.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-rule bg-surface text-[11px] font-mono text-ink-muted">
              <SparklesIcon className="w-3.5 h-3.5 text-coral" />
              <span>IntelliFlow AI Chat</span>
            </div>

            <h1 className="text-2xl sm:text-3xl lg:text-[2.25rem] font-semibold tracking-[-0.03em] text-ink">
              What can I help you with today?
            </h1>

            <p className="text-sm text-ink-muted max-w-lg mx-auto leading-relaxed">
              Ask IntelliFlow to research, analyze, write, code or automate your work.
            </p>
          </div>

          {renderComposer(false)}

          {/* Compact Suggested Prompts */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {SUGGESTED_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleSuggestedPromptClick(item.prompt)}
                className="group rounded-lg border border-rule bg-surface/80 hover:bg-surface-elevated hover:border-coral-border px-3.5 py-2.5 text-left transition-colors duration-150 cursor-pointer flex items-center justify-between gap-3"
              >
                <span className="text-xs font-medium text-ink group-hover:text-coral transition-colors truncate">
                  {item.label}
                </span>
                <span className="text-[11px] text-ink-faint truncate shrink-0">
                  {item.hint}
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : (
        /* ── Active Conversation View ──────────────────────── */
        <div className="flex-1 flex flex-col justify-between space-y-6 pb-4">
          {/* Conversation Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-rule">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="w-2 h-2 rounded-full bg-emerald" />
              <span>Session conversation</span>
              <span className="text-ink-faint">·</span>
              <span className="text-[11px] font-mono text-ink-faint">
                Completed runs are recorded in Workflows &amp; Activity
              </span>
            </div>

            <div className="flex items-center gap-2">
              {renderHistoryControls()}
              {onInspectInWorkflows && (
                <Button variant="ghost" size="sm" onClick={onInspectInWorkflows}>
                  Open Workflows
                </Button>
              )}
              <Button variant="outline" size="sm" onClick={handleNewChat}>
                New chat
              </Button>
            </div>
          </div>

          {/* Messages Stream */}
          <div className="flex-1 space-y-6">
            {turns.map((turn) => {
              const isExpanded = Boolean(expandedDetailsIds[turn.id]);
              const wf = turn.workflowResponse;
              const extracted = turn.extracted;
              const isCopied = copiedTurnId === turn.id;
              const artifacts = turn.artifactsResponse?.artifacts ?? [];

              return (
                <div key={turn.id} className="space-y-4 animate-in-subtle">
                  {/* User Message */}
                  <div className="flex justify-end">
                    <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-tr-sm border border-rule-strong bg-surface-elevated px-4 py-3 text-sm text-ink shadow-sm space-y-1">
                      <p className="whitespace-pre-wrap leading-relaxed">{turn.prompt}</p>
                      <p className="text-[10px] font-mono text-ink-faint text-right">
                        {turn.createdAt}
                      </p>
                    </div>
                  </div>

                  {/* Assistant Response */}
                  <div className="rounded-2xl border border-rule bg-surface p-5 sm:p-6 shadow-editorial space-y-4">
                    {turn.status === "running" ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5 text-sm font-medium text-ink">
                            <RefreshCwIcon className="w-4 h-4 text-coral animate-spin shrink-0" />
                            <span>{statusLabel || "Planning the task…"}</span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-xs text-ink-muted">
                              {taskContext.elapsedTime}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCancelActiveRequest(turn.id)}
                              className="px-2 py-0.5 rounded-sm border border-rule bg-canvas text-[11px] font-medium text-ink-muted hover:text-ink hover:border-rule-strong transition-colors cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        </div>

                        {/* Honest live status: full stage queue in step-by-step, concise status in autonomous */}
                        {executionMode === "step-by-step" ? (
                          <>
                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                              {AGENT_PIPELINE_ORDER.map((item) => {
                                const member = agents?.[item.role];
                                const state = member?.state ?? "waiting";
                                const stateLabel =
                                  state === "completed"
                                    ? "Done"
                                    : state === "working" || state === "planning" || state === "thinking"
                                    ? "Active"
                                    : state === "failed"
                                    ? "Failed"
                                    : "Queued";
                                return (
                                  <div
                                    key={item.role}
                                    className={cn(
                                      "rounded-lg border px-2.5 py-2 space-y-1 transition-colors",
                                      state === "working" || state === "planning" || state === "thinking"
                                        ? "border-coral/50 bg-canvas"
                                        : state === "completed"
                                        ? "border-emerald/40 bg-canvas"
                                        : "border-rule bg-canvas/60"
                                    )}
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[11px] font-medium text-ink">{item.label}</span>
                                      <span
                                        className={cn(
                                          "text-[10px] font-mono",
                                          state === "working" || state === "planning" || state === "thinking"
                                            ? "text-coral"
                                            : state === "completed"
                                            ? "text-emerald"
                                            : "text-ink-faint"
                                        )}
                                      >
                                        {stateLabel}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>

                            <p className="text-xs text-ink-muted leading-relaxed">
                              Running sequentially on the backend engine (Planner → Researcher → Analyst → Writer → Reviewer). Downstream stages remain queued until backend execution completes.
                            </p>
                          </>
                        ) : (
                          <p className="text-xs text-ink-muted leading-relaxed">
                            Evaluating request complexity and routing between direct AI response or multi-agent execution.
                          </p>
                        )}
                      </div>
                    ) : turn.status === "failed" ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2.5">
                          <AlertCircleIcon className="w-4 h-4 text-coral shrink-0 mt-0.5" />
                          <div className="space-y-1.5 flex-1 min-w-0">
                            <p className="text-sm font-semibold text-ink">
                              Unable to complete this request
                            </p>
                            <p className="text-xs sm:text-sm text-coral leading-relaxed break-words">
                              {turn.errorMessage || "Workflow execution failed."}
                            </p>
                            <p className="text-[11px] text-ink-muted leading-relaxed">
                              You can retry immediately, edit your prompt in the composer, or inspect stage logs below.
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={isRunning}
                            onClick={() => void executePromptTurn(turn.prompt, turn.id)}
                          >
                            Retry
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isRunning}
                            onClick={() => handleEditPromptFromTurn(turn.prompt)}
                          >
                            Edit prompt
                          </Button>
                          {wf && (
                            <button
                              type="button"
                              onClick={() => toggleExecutionDetails(turn.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                            >
                              <span>{isExpanded ? "Hide execution details" : "View execution details"}</span>
                              <ChevronDownIcon
                                className={cn("w-3.5 h-3.5 transition-transform", isExpanded && "rotate-180")}
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : turn.status === "missing_output" ? (
                      <div className="space-y-3">
                        <div className="flex items-start gap-2.5">
                          <AlertCircleIcon className="w-4 h-4 text-coral shrink-0 mt-0.5" />
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-ink">
                              No final answer was returned
                            </p>
                            <p className="text-xs text-ink-muted leading-relaxed">
                              {turn.errorMessage ||
                                "The workflow completed, but the backend did not return report sections or Markdown output."}
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={isRunning}
                            onClick={() => void executePromptTurn(turn.prompt, turn.id)}
                          >
                            Retry
                          </Button>
                          {wf && (
                            <button
                              type="button"
                              onClick={() => toggleExecutionDetails(turn.id)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                            >
                              <span>{isExpanded ? "Hide execution details" : "View execution details"}</span>
                              <ChevronDownIcon
                                className={cn("w-3.5 h-3.5 transition-transform", isExpanded && "rotate-180")}
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Completed with real AI response */
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rule">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-6 h-6 rounded-md bg-coral text-white text-xs font-semibold flex items-center justify-center shrink-0">
                              IF
                            </span>
                            <div className="min-w-0">
                              <h2 className="text-sm font-semibold text-ink truncate">
                                {extracted?.title || "IntelliFlow Response"}
                              </h2>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            {turn.mode === "direct_chat" || !wf ? (
                              <Badge variant="info" size="sm" dot>
                                Direct AI
                              </Badge>
                            ) : extracted?.isVerified ? (
                              <Badge variant="success" size="sm" dot>
                                Verified
                              </Badge>
                            ) : (
                              <Badge variant="warning" size="sm" dot>
                                Draft · Unverified
                              </Badge>
                            )}
                            {wf?.elapsedTime ? (
                              <span className="font-mono text-[11px] text-ink-muted">
                                {wf.elapsedTime}
                              </span>
                            ) : turn.latencyMs ? (
                              <span className="font-mono text-[11px] text-ink-muted">
                                {turn.latencyMs}ms
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {/* Primary AI Answer */}
                        <MarkdownRenderer content={extracted?.markdown || ""} />

                        {/* Supporting Artifacts (when backend persisted artifact records) */}
                        {artifacts.length > 0 && (
                          <div className="rounded-xl border border-rule bg-canvas/70 p-3.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-ink-muted">
                                Generated Artifact
                              </span>
                              <Badge
                                variant={artifacts[0].verifiedStatus === "verified" ? "success" : "neutral"}
                                size="sm"
                              >
                                {artifacts[0].verifiedStatus}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-ink truncate">
                                  {artifacts[0].title}
                                </p>
                                <p className="text-[11px] text-ink-muted font-mono">
                                  {artifacts[0].sections?.length ?? 0} sections · ID {artifacts[0].id}
                                </p>
                              </div>
                              {extracted?.markdown && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  icon={<DownloadIcon className="w-3.5 h-3.5" />}
                                  onClick={() =>
                                    downloadMarkdownFile(
                                      artifacts[0].title || "intelliflow-artifact",
                                      extracted.markdown
                                    )
                                  }
                                >
                                  Download .md
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Response Action Bar */}
                        <div className="pt-3 border-t border-rule flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                void handleCopyResponse(turn.id, extracted?.markdown || "")
                              }
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rule bg-canvas hover:border-rule-strong text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                            >
                              {isCopied ? (
                                <>
                                  <CheckCircleIcon className="w-3.5 h-3.5 text-emerald" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <CopyIcon className="w-3.5 h-3.5" />
                                  <span>Copy response</span>
                                </>
                              )}
                            </button>

                            {artifacts.length === 0 && extracted?.markdown && (
                              <button
                                type="button"
                                onClick={() =>
                                  downloadMarkdownFile(
                                    extracted.title || "intelliflow-response",
                                    extracted.markdown
                                  )
                                }
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-rule bg-canvas hover:border-rule-strong text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
                              >
                                <DownloadIcon className="w-3.5 h-3.5" />
                                <span>Export .md</span>
                              </button>
                            )}
                          </div>

                          {wf && (
                            <button
                              type="button"
                              onClick={() => toggleExecutionDetails(turn.id)}
                              aria-expanded={isExpanded}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors cursor-pointer"
                            >
                              <span>
                                {isExpanded ? "Hide execution details" : "View execution details"}
                              </span>
                              <ChevronDownIcon
                                className={cn(
                                  "w-3.5 h-3.5 transition-transform duration-150",
                                  isExpanded && "rotate-180 text-coral"
                                )}
                              />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Expandable Execution Details */}
                    {isExpanded && wf && (
                      <div className="pt-4 mt-2 border-t border-rule space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-ink-muted">
                          <span>Workflow ID: {wf.id}</span>
                          <span>
                            {wf.totalTokens.toLocaleString()} tokens · Confidence {wf.confidenceScore}%
                          </span>
                        </div>

                        {/* 5-Agent Actual Stage Breakdown */}
                        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                          {AGENT_PIPELINE_ORDER.map((item, idx) => {
                            const member = wf.agents?.[item.role];
                            return (
                              <div
                                key={item.role}
                                className="rounded-lg border border-rule bg-canvas/70 p-3 space-y-1.5"
                              >
                                <div className="flex items-center justify-between">
                                  <span
                                    className="w-5 h-5 rounded-md text-[10px] font-mono font-semibold text-white flex items-center justify-center"
                                    style={{ backgroundColor: item.accent }}
                                  >
                                    0{idx + 1}
                                  </span>
                                  <Badge
                                    variant={
                                      member?.state === "completed"
                                        ? "success"
                                        : member?.state === "failed"
                                        ? "error"
                                        : "neutral"
                                    }
                                    size="sm"
                                  >
                                    {member?.state ?? "unknown"}
                                  </Badge>
                                </div>
                                <p className="text-xs font-semibold text-ink">{item.label}</p>
                                <p className="text-[11px] text-ink-muted line-clamp-2 leading-snug">
                                  {member?.stateDescription || "No stage details returned"}
                                </p>
                                {member && (
                                  <p className="text-[10px] font-mono text-ink-faint">
                                    {member.latencyMs}ms · {member.tokensProcessed} tok
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        {wf.activityEvents && wf.activityEvents.length > 0 && (
                          <ActivityFeed events={wf.activityEvents} maxHeight="h-48" />
                        )}

                        {wf.draftArtifact?.sections?.length > 0 && (
                          <ArtifactViewer
                            task={{
                              id: wf.id,
                              title: wf.title,
                              objective: wf.objective,
                              status: wf.status,
                              activeStage: wf.activeStage,
                              elapsedTime: wf.elapsedTime,
                              totalTokens: wf.totalTokens,
                              confidenceScore: wf.confidenceScore,
                              draftArtifact: wf.draftArtifact,
                            }}
                            className="max-h-96"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={threadEndRef} />
          </div>

          {/* Follow-up Composer */}
          <div className="sticky bottom-0 pt-2 bg-canvas/95 backdrop-blur-xs">
            {renderComposer(true)}
          </div>
        </div>
      )}
    </div>
  );
}
