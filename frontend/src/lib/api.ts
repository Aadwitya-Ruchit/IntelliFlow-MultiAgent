/**
 * IntelliFlow — API Client Utilities
 */

import { HealthResponse } from "@/types";
import {
  ActivityFeedItem,
  ChatApiResponse,
  ConversationDetailResponse,
  ConversationSummary,
  WorkflowArtifactsResponse,
  WorkflowStatusResponse,
} from "@/types/workforce";
import { authenticatedFetch } from "@/lib/authenticatedFetch.mjs";
import { getSupabaseClient } from "@/lib/supabase";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000";

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number;
}

/**
 * Base fetch helper.
 * Throws if the response is not ok or times out.
 */
export async function apiFetch<T>(
  path: string,
  init?: ApiFetchOptions
): Promise<T> {
  const url = `${API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const supabase = getSupabaseClient();
  if (!supabase) throw new Error("Supabase authentication is not configured.");

  const { timeoutMs, signal: externalSignal, ...fetchInit } = init ?? {};
  const controller = new AbortController();
  let timedOut = false;

  const abortFromExternal = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", abortFromExternal, { once: true });
    }
  }

  const timeoutId =
    typeof timeoutMs === "number" && timeoutMs > 0
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  let response: Response;
  try {
    response = await authenticatedFetch({
      url,
      init: {
        ...fetchInit,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          ...fetchInit.headers,
        },
      },
      fetchImpl: fetch,
      getAccessToken: async () => {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw new Error("Could not read the current sign-in session.");
        return data.session?.access_token ?? null;
      },
      refreshAccessToken: async () => {
        const { data, error } = await supabase.auth.refreshSession();
        return error ? null : data.session?.access_token ?? null;
      },
      signOut: async () => supabase.auth.signOut(),
      onUnauthorized: () => {
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("intelliflow:auth-expired"));
        }
      },
    });
  } catch (err: unknown) {
    if (timedOut) {
      throw new Error("Request timed out waiting for the IntelliFlow backend.");
    }
    throw err;
  } finally {
    if (timeoutId !== null) clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", abortFromExternal);
    }
  }

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => ({}))) as {
      detail?: string | Array<{ msg?: string }> | Record<string, unknown>;
    };
    let detailMsg: string | undefined;
    if (typeof errorBody.detail === "string") {
      detailMsg = errorBody.detail;
    } else if (Array.isArray(errorBody.detail)) {
      detailMsg = errorBody.detail
        .map((d) => d.msg || JSON.stringify(d))
        .join("; ");
    } else if (errorBody.detail) {
      detailMsg = JSON.stringify(errorBody.detail);
    }

    throw new Error(
      detailMsg ?? `HTTP ${response.status}: ${response.statusText}`
    );
  }

  return response.json() as Promise<T>;
}

/**
 * Fetch backend health status with timeout handling.
 */
export async function fetchHealthStatus(timeoutMs = 4000): Promise<{
  data: HealthResponse | null;
  ok: boolean;
  latencyMs: number;
  error?: string;
}> {
  const startTime = performance.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const url = `${API_BASE_URL}/api/v1/health`;
    const response = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: {
        Accept: "application/json",
      },
    });

    clearTimeout(timeoutId);
    const latencyMs = Math.round(performance.now() - startTime);

    if (!response.ok) {
      return {
        data: null,
        ok: false,
        latencyMs,
        error: `HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as HealthResponse;
    return {
      data,
      ok: true,
      latencyMs,
    };
  } catch (err: unknown) {
    clearTimeout(timeoutId);
    const latencyMs = Math.round(performance.now() - startTime);
    const errorMessage =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Request timed out"
          : err.message
        : "Failed to connect";

    return {
      data: null,
      ok: false,
      latencyMs,
      error: errorMessage,
    };
  }
}

export interface CreateWorkflowParams {
  goalPrompt: string;
  executionMode?: "autonomous" | "step-by-step";
  model?: string;
  signal?: AbortSignal;
}

/**
 * Execute a multi-agent workflow on the backend.
 * Calls POST /api/v1/workflows
 */
export async function createWorkflow(
  params: CreateWorkflowParams | string
): Promise<WorkflowStatusResponse> {
  const payload =
    typeof params === "string"
      ? { goalPrompt: params, executionMode: "autonomous", model: undefined }
      : {
          goalPrompt: params.goalPrompt,
          executionMode: params.executionMode ?? "autonomous",
          model: params.model?.trim() || undefined,
        };

  const signal = typeof params === "string" ? undefined : params.signal;

  return apiFetch<WorkflowStatusResponse>("/api/v1/workflows", {
    method: "POST",
    body: JSON.stringify(payload),
    timeoutMs: 75000,
    signal,
  });
}

/**
 * Retrieve workflow execution state by ID.
 * Calls GET /api/v1/workflows/:id
 */
export async function getWorkflow(
  workflowId: string
): Promise<WorkflowStatusResponse> {
  return apiFetch<WorkflowStatusResponse>(
    `/api/v1/workflows/${encodeURIComponent(workflowId)}`,
    { timeoutMs: 15000 }
  );
}

/**
 * Retrieve artifacts compiled by a workflow.
 * Calls GET /api/v1/workflows/:id/artifacts
 */
export async function getWorkflowArtifacts(
  workflowId: string
): Promise<WorkflowArtifactsResponse> {
  return apiFetch<WorkflowArtifactsResponse>(
    `/api/v1/workflows/${encodeURIComponent(workflowId)}/artifacts`,
    { timeoutMs: 15000 }
  );
}

export interface SendChatParams {
  message: string;
  executionMode?: "autonomous" | "step-by-step";
  model?: string;
  conversationId?: string | null;
  signal?: AbortSignal;
}

/**
 * Send a natural-language chat message through the intelligent intent router.
 * Calls POST /api/v1/chat
 */
export async function sendChatMessage(
  params: SendChatParams
): Promise<ChatApiResponse> {
  return apiFetch<ChatApiResponse>("/api/v1/chat", {
    method: "POST",
    body: JSON.stringify({
      message: params.message,
      executionMode: params.executionMode ?? "autonomous",
      model: params.model?.trim() || undefined,
      conversationId: params.conversationId || undefined,
    }),
    timeoutMs: 75000,
    signal: params.signal,
  });
}

export async function recordCancelledChat(params: {
  message: string;
  executionMode?: "autonomous" | "step-by-step";
  conversationId?: string | null;
  reason?: string;
}): Promise<{ conversationId: string; status: string }> {
  return apiFetch<{ conversationId: string; status: string }>("/api/v1/chat/cancelled", {
    method: "POST",
    body: JSON.stringify({
      message: params.message,
      executionMode: params.executionMode ?? "autonomous",
      conversationId: params.conversationId || undefined,
      reason: params.reason ?? "Request cancelled before completion by user.",
    }),
    timeoutMs: 10000,
  });
}

export async function listConversations(limit = 20): Promise<ConversationSummary[]> {
  return apiFetch<ConversationSummary[]>(`/api/v1/chat/conversations?limit=${limit}`, {
    timeoutMs: 15000,
  });
}

export async function getConversation(
  conversationId: string
): Promise<ConversationDetailResponse> {
  return apiFetch<ConversationDetailResponse>(
    `/api/v1/chat/conversations/${encodeURIComponent(conversationId)}`,
    { timeoutMs: 15000 }
  );
}

export async function listActivityFeed(limit = 50): Promise<ActivityFeedItem[]> {
  return apiFetch<ActivityFeedItem[]>(`/api/v1/activity?limit=${limit}`, {
    timeoutMs: 15000,
  });
}

/**
 * List recent workflow executions.
 * Calls GET /api/v1/workflows
 */
export async function listRecentWorkflows(
  limit = 20
): Promise<Array<Record<string, unknown>>> {
  return apiFetch<Array<Record<string, unknown>>>(
    `/api/v1/workflows?limit=${limit}`,
    { timeoutMs: 15000 }
  );
}
