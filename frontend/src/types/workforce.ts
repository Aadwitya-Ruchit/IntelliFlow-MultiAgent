/**
 * IntelliFlow — Workforce & Execution Types
 */

export type AgentState = "idle" | "thinking" | "planning" | "working" | "waiting" | "completed" | "failed";

export type AgentRole = "planner" | "researcher" | "analyst" | "writer" | "reviewer";

export interface AgentWorkforceMember {
  id: string;
  role: AgentRole;
  name: string;
  codename: string;
  specialty: string;
  state: AgentState;
  stateDescription: string;
  activeTool?: string;
  currentThought?: string;
  outputSnippet?: string;
  progressPercent: number;
  tokensProcessed: number;
  latencyMs: number;
  avatarVariant: string;
}

export interface ActivityEvent {
  id: string;
  timestamp: string;
  agentRole: AgentRole;
  agentName: string;
  message: string;
  type: "plan" | "discovery" | "synthesis" | "draft" | "critique" | "system";
  meta?: Record<string, string | number>;
}

export interface TaskSection {
  heading: string;
  content: string;
  contributorRole: AgentRole;
  status: "drafted" | "reviewing" | "verified" | "pending";
}

export interface TaskContextData {
  id: string;
  title: string;
  objective: string;
  status: "in_progress" | "completed" | "paused" | "idle" | "failed";
  activeStage: string;
  elapsedTime: string;
  totalTokens: number;
  confidenceScore: number;
  draftArtifact: {
    title: string;
    sections: TaskSection[];
  };
}

export interface WorkflowStatusResponse {
  id: string;
  title: string;
  objective: string;
  status: "in_progress" | "completed" | "paused" | "idle" | "failed";
  activeStage: string;
  elapsedTime: string;
  totalTokens: number;
  confidenceScore: number;
  draftArtifact: {
    title: string;
    sections: TaskSection[];
  };
  agents?: Record<AgentRole, AgentWorkforceMember>;
  activityEvents?: ActivityEvent[];
}

export interface WorkflowArtifactItem {
  id: string;
  workflowId: string;
  title: string;
  sections: TaskSection[];
  markdownContent: string;
  verifiedStatus: string;
  createdAt: string | null;
}

export interface WorkflowArtifactsResponse {
  workflowId: string;
  artifacts: WorkflowArtifactItem[];
  count: number;
}

export interface ChatApiResponse {
  id: string;
  conversationId: string;
  mode: "direct_chat" | "workflow";
  intent: string;
  routeReason: string;
  reply: string;
  title: string;
  model?: string | null;
  provider?: string | null;
  isFallback: boolean;
  tokensUsed: number;
  latencyMs: number;
  workflow: WorkflowStatusResponse | null;
  artifacts: WorkflowArtifactItem[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  messageCount: number;
  lastMode: "direct_chat" | "workflow" | string;
  lastPreview: string;
  createdAt: string | null;
  updatedAt: string | null;
}

export interface PersistedChatMessage {
  id: string;
  role: "user" | "assistant" | string;
  content: string;
  executionMode: "direct_chat" | "workflow" | string;
  status: string;
  intent?: string | null;
  workflowId?: string | null;
  provider?: string | null;
  model?: string | null;
  tokensUsed: number;
  latencyMs: number;
  errorMessage?: string | null;
  metadata?: Record<string, unknown>;
  workflow?: WorkflowStatusResponse | null;
  artifacts?: WorkflowArtifactItem[];
  createdAt: string | null;
}

export interface ConversationDetailResponse {
  id: string;
  title: string;
  createdAt: string | null;
  updatedAt: string | null;
  messages: PersistedChatMessage[];
}

export interface ActivityFeedItem {
  id: string;
  executionType: "direct_chat" | "workflow" | string;
  conversationId?: string | null;
  workflowId?: string | null;
  title: string;
  promptPreview: string;
  status: string;
  intent?: string | null;
  duration: string;
  tokensUsed: number;
  events: Array<{ timestamp?: string; type?: string; agentRole?: string; agentName?: string; message: string }>;
  details?: Record<string, unknown>;
  createdAt: string | null;
}

export interface WorkflowStageStep {
  stepIndex: number;
  stageName?: string;
  label?: string;
  elapsedTime: string;
  agentStates: Record<AgentRole, {
    state: AgentState;
    stateDescription: string;
    activeTool?: string;
    currentThought?: string;
    outputSnippet?: string;
    progressPercent: number;
  }>;
  newEvents: ActivityEvent[];
  artifactUpdate?: {
    sectionIndex: number;
    content: string;
    status: TaskSection["status"];
  };
}

export type SimulationStep = WorkflowStageStep;
