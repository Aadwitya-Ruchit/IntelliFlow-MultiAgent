import type {
  AgentRole,
  AgentWorkforceMember,
  TaskSection,
  WorkflowArtifactItem,
  WorkflowArtifactsResponse,
  WorkflowStatusResponse,
} from "@/types/workforce";

export interface ExtractedFinalResponse {
  hasAnswer: boolean;
  title: string;
  markdown: string;
  sections: TaskSection[];
  artifacts: WorkflowArtifactItem[];
  isVerified: boolean;
  confidenceScore: number;
}

export interface FormattedWorkflowFailure {
  kind: "timeout" | "auth" | "network" | "failed" | "error";
  message: string;
}

export function mapWorkflowStageLabel(
  activeStage?: string,
  agents?: Record<AgentRole, AgentWorkforceMember> | null
): string;

export function extractFinalResponse(
  workflowResponse: WorkflowStatusResponse | null | undefined,
  artifactsResponse?: WorkflowArtifactsResponse | null
): ExtractedFinalResponse;

export function formatWorkflowFailure(
  source: Error | WorkflowStatusResponse | unknown
): FormattedWorkflowFailure;

export function runWithPolling(params: {
  initialResponse: WorkflowStatusResponse;
  getWorkflow: (workflowId: string) => Promise<WorkflowStatusResponse>;
  shouldStop?: () => boolean;
  onProgress?: (response: WorkflowStatusResponse) => void;
  pollIntervalMs?: number;
  maxPolls?: number;
  waitImpl?: (ms: number) => Promise<void>;
}): Promise<WorkflowStatusResponse>;
