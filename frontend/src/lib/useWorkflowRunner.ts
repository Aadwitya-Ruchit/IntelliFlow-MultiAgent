"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import {
  AgentRole,
  AgentWorkforceMember,
  ActivityEvent,
  TaskContextData,
  WorkflowArtifactsResponse,
  WorkflowStatusResponse,
} from "@/types/workforce";
import { INITIAL_AGENTS, INITIAL_TASK_CONTEXT } from "@/mock/workforceData";
import { getWorkflow, getWorkflowArtifacts, sendChatMessage } from "@/lib/api";
import {
  extractFinalResponse,
  formatWorkflowFailure,
  mapWorkflowStageLabel,
  runWithPolling,
  type ExtractedFinalResponse,
} from "@/lib/chatWorkflow.mjs";

interface UseWorkflowRunnerProps {
  customTaskPrompt?: string;
  onComplete?: (response: WorkflowStatusResponse) => void;
}

const TOTAL_PIPELINE_STAGES = 5;

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
}

function createInFlightAgents(
  baseAgents: Record<AgentRole, AgentWorkforceMember>
): Record<AgentRole, AgentWorkforceMember> {
  return {
    planner: {
      ...baseAgents.planner,
      state: "working",
      stateDescription: "Planning the task and decomposing requirements...",
      progressPercent: 0,
      activeTool: undefined,
      currentThought: undefined,
      outputSnippet: undefined,
    },
    researcher: {
      ...baseAgents.researcher,
      state: "waiting",
      stateDescription: "Standing by for sequential Planner handoff",
      progressPercent: 0,
      activeTool: undefined,
      currentThought: undefined,
      outputSnippet: undefined,
    },
    analyst: {
      ...baseAgents.analyst,
      state: "waiting",
      stateDescription: "Standing by for sequential Researcher handoff",
      progressPercent: 0,
      activeTool: undefined,
      currentThought: undefined,
      outputSnippet: undefined,
    },
    writer: {
      ...baseAgents.writer,
      state: "waiting",
      stateDescription: "Standing by for sequential Analyst handoff",
      progressPercent: 0,
      activeTool: undefined,
      currentThought: undefined,
      outputSnippet: undefined,
    },
    reviewer: {
      ...baseAgents.reviewer,
      state: "waiting",
      stateDescription: "Standing by for sequential Writer handoff",
      progressPercent: 0,
      activeTool: undefined,
      currentThought: undefined,
      outputSnippet: undefined,
    },
  };
}

export interface WorkflowExecutionResult {
  conversationId?: string;
  mode?: "direct_chat" | "workflow";
  intent?: string;
  tokensUsed?: number;
  latencyMs?: number;
  cancelled?: boolean;
  workflowResponse: WorkflowStatusResponse | null;
  artifactsResponse: WorkflowArtifactsResponse | null;
  extracted: ExtractedFinalResponse | null;
  errorMessage?: string;
  errorKind?: string;
}

export function useWorkflowRunner({
  customTaskPrompt,
  onComplete,
}: UseWorkflowRunnerProps = {}) {
  const [isRunning, setIsRunning] = useState(false);
  const [currentStageIndex, setCurrentStageIndex] = useState(0);
  const [agents, setAgents] = useState<Record<AgentRole, AgentWorkforceMember>>(INITIAL_AGENTS);
  const [activityEvents, setActivityEvents] = useState<ActivityEvent[]>([]);
  const [taskContext, setTaskContext] = useState<TaskContextData>(INITIAL_TASK_CONTEXT);
  const [statusLabel, setStatusLabel] = useState<string>("");
  const [errorMessage, setErrorMessage] = useState<string>("");

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const elapsedSecondsRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const unmountedRef = useRef(false);
  const inFlightRef = useRef(false);

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      stopTimer();
      abortControllerRef.current?.abort();
    };
  }, [stopTimer]);

  const startTimer = useCallback(() => {
    stopTimer();
    elapsedSecondsRef.current = 0;
    timerRef.current = setInterval(() => {
      if (unmountedRef.current) return;
      elapsedSecondsRef.current += 1;
      const formatted = formatElapsed(elapsedSecondsRef.current);
      setTaskContext((prev) => ({
        ...prev,
        elapsedTime: formatted,
      }));
    }, 1000);
  }, [stopTimer]);

  const startTask = useCallback(
    async (
      promptText: string,
      mode: "autonomous" | "step-by-step" = "autonomous",
      model?: string,
      conversationId?: string | null
    ): Promise<WorkflowExecutionResult> => {
      if (inFlightRef.current) {
        return {
          workflowResponse: null,
          artifactsResponse: null,
          extracted: null,
          errorKind: "in_flight",
          errorMessage: "A workflow request is already in progress.",
        };
      }

      const activePrompt = (promptText || customTaskPrompt || "").trim();
      if (!activePrompt) {
        return {
          workflowResponse: null,
          artifactsResponse: null,
          extracted: null,
          errorKind: "validation",
          errorMessage: "Please enter a prompt before sending.",
        };
      }

      inFlightRef.current = true;
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsRunning(true);
      setErrorMessage("");
      setCurrentStageIndex(0);
      setStatusLabel(
        mode === "step-by-step"
          ? "Planning the task…"
          : "Processing request…"
      );

      setTaskContext({
        id: "wf-pending",
        title: activePrompt,
        objective: activePrompt,
        status: "in_progress",
        activeStage:
          mode === "step-by-step"
            ? "Stage 1: Intent & Task Decomposition"
            : "Routing request…",
        elapsedTime: "00m 00s",
        totalTokens: 0,
        confidenceScore: 0,
        draftArtifact: {
          title: activePrompt,
          sections: [],
        },
      });

      setAgents(createInFlightAgents(INITIAL_AGENTS));
      setActivityEvents([
        {
          id: `ev-${Date.now()}-init`,
          timestamp: new Date().toLocaleTimeString([], { hour12: false }),
          agentRole: "planner",
          agentName: "Architect (PL-01)",
          message: `Submitted request to backend router: "${activePrompt.slice(0, 80)}"`,
          type: "plan",
        },
      ]);

      startTimer();

      try {
        const chatRes = await sendChatMessage({
          message: activePrompt,
          executionMode: mode,
          model,
          conversationId,
          signal: controller.signal,
        });

        if (unmountedRef.current || controller.signal.aborted) {
          return {
            cancelled: true,
            conversationId: chatRes.conversationId,
            workflowResponse: null,
            artifactsResponse: null,
            extracted: null,
          };
        }

        if (chatRes.mode === "direct_chat" || !chatRes.workflow) {
          stopTimer();
          const replyMarkdown = (chatRes.reply || "").trim();
          const directExtracted: ExtractedFinalResponse = {
            hasAnswer: replyMarkdown.length > 0,
            title: chatRes.title || activePrompt,
            markdown: replyMarkdown,
            sections: [],
            artifacts: [],
            isVerified: false,
            confidenceScore: 0,
          };
          setStatusLabel(directExtracted.hasAnswer ? "Completed" : "Completed without output");
          setIsRunning(false);
          return {
            cancelled: false,
            conversationId: chatRes.conversationId,
            mode: "direct_chat",
            intent: chatRes.intent,
            tokensUsed: chatRes.tokensUsed,
            latencyMs: chatRes.latencyMs,
            workflowResponse: null,
            artifactsResponse: null,
            extracted: directExtracted,
          };
        }

        const initialResponse = chatRes.workflow;

        const response = await runWithPolling({
          initialResponse,
          getWorkflow,
          shouldStop: () => unmountedRef.current || controller.signal.aborted,
          onProgress: (progressRes) => {
            if (unmountedRef.current) return;
            setStatusLabel(
              mapWorkflowStageLabel(progressRes.activeStage, progressRes.agents)
            );
            if (progressRes.agents) {
              setAgents(progressRes.agents as Record<AgentRole, AgentWorkforceMember>);
            }
          },
        });

        if (unmountedRef.current || controller.signal.aborted) {
          return {
            cancelled: true,
            workflowResponse: null,
            artifactsResponse: null,
            extracted: null,
          };
        }

        let artifactsResponse: WorkflowArtifactsResponse | null = null;
        if (Array.isArray(chatRes.artifacts) && chatRes.artifacts.length > 0) {
          artifactsResponse = {
            workflowId: response.id,
            artifacts: chatRes.artifacts,
            count: chatRes.artifacts.length,
          };
        } else if (response.id && response.status === "completed") {
          try {
            artifactsResponse = await getWorkflowArtifacts(response.id);
          } catch {
            // Non-fatal: response.draftArtifact already carries sections if present
            artifactsResponse = null;
          }
        }

        if (unmountedRef.current) {
          return {
            cancelled: true,
            workflowResponse: null,
            artifactsResponse: null,
            extracted: null,
          };
        }

        stopTimer();

        setTaskContext({
          id: response.id,
          title: response.title,
          objective: response.objective,
          status: response.status,
          activeStage: response.activeStage || "Mission Completed",
          elapsedTime: response.elapsedTime,
          totalTokens: response.totalTokens,
          confidenceScore: response.confidenceScore,
          draftArtifact: response.draftArtifact,
        });

        if (response.agents) {
          setAgents(response.agents as Record<AgentRole, AgentWorkforceMember>);
        }

        if (response.activityEvents && response.activityEvents.length > 0) {
          setActivityEvents(response.activityEvents);
        }

        if (response.status === "failed") {
          const failure = formatWorkflowFailure(response);
          setErrorMessage(failure.message);
          setStatusLabel("Execution failed");
          setIsRunning(false);
          return {
            conversationId: chatRes.conversationId,
            mode: "workflow",
            intent: chatRes.intent,
            workflowResponse: response,
            artifactsResponse,
            extracted: null,
            errorKind: failure.kind,
            errorMessage: failure.message,
          };
        }

        const extracted = extractFinalResponse(response, artifactsResponse);
        setCurrentStageIndex(TOTAL_PIPELINE_STAGES - 1);
        setStatusLabel(extracted.hasAnswer ? "Completed" : "Completed without output");
        setIsRunning(false);
        onComplete?.(response);

        return {
          cancelled: false,
          conversationId: chatRes.conversationId,
          mode: "workflow",
          intent: chatRes.intent,
          tokensUsed: response.totalTokens,
          workflowResponse: response,
          artifactsResponse,
          extracted,
        };
      } catch (err: unknown) {
        stopTimer();
        if (unmountedRef.current || controller.signal.aborted) {
          setIsRunning(false);
          return {
            cancelled: true,
            workflowResponse: null,
            artifactsResponse: null,
            extracted: null,
            errorKind: "cancelled",
            errorMessage: "Request cancelled before completion. Retry to run again.",
          };
        }

        const failure = formatWorkflowFailure(err);
        setErrorMessage(failure.message);
        setStatusLabel("Execution failed");

        setTaskContext((prev) => ({
          ...prev,
          status: "failed",
          activeStage: "Execution Failed",
        }));

        setAgents((prev) => {
          const updated = { ...prev };
          for (const role of Object.keys(updated) as AgentRole[]) {
            if (updated[role].state === "working") {
              updated[role] = {
                ...updated[role],
                state: "failed",
                stateDescription: `Execution interrupted: ${failure.message}`,
              };
            }
          }
          return updated;
        });

        setActivityEvents((prev) => [
          ...prev,
          {
            id: `ev-${Date.now()}-err`,
            timestamp: new Date().toLocaleTimeString([], { hour12: false }),
            agentRole: "reviewer",
            agentName: "System",
            message: `Execution failed: ${failure.message}`,
            type: "system",
          },
        ]);

        setIsRunning(false);
        return {
          workflowResponse: null,
          artifactsResponse: null,
          extracted: null,
          errorKind: failure.kind,
          errorMessage: failure.message,
        };
      } finally {
        inFlightRef.current = false;
      }
    },
    [customTaskPrompt, onComplete, startTimer, stopTimer]
  );

  const resetTask = useCallback(() => {
    abortControllerRef.current?.abort();
    inFlightRef.current = false;
    stopTimer();
    setIsRunning(false);
    setErrorMessage("");
    setStatusLabel("");
    setCurrentStageIndex(0);
    setAgents(INITIAL_AGENTS);
    setActivityEvents([]);
    setTaskContext(INITIAL_TASK_CONTEXT);
  }, [stopTimer]);

  return {
    isRunning,
    currentStageIndex,
    totalStages: TOTAL_PIPELINE_STAGES,
    agents,
    activityEvents,
    taskContext,
    statusLabel,
    errorMessage,
    startTask,
    resetTask,
  };
}
