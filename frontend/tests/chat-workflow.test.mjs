import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  extractFinalResponse,
  formatWorkflowFailure,
  mapWorkflowStageLabel,
  runWithPolling,
} from "../src/lib/chatWorkflow.mjs";

const SRC_ROOT = join(import.meta.dirname, "..", "src");

describe("Chat-First Workflow & Response Extraction Suite", () => {
  test("1. Extracts primary Markdown answer from workflow draftArtifact sections", () => {
    const workflowResponse = {
      id: "wf-abc123",
      title: "RAG Architecture Overview",
      objective: "Research RAG architectures",
      status: "completed",
      activeStage: "Mission Completed",
      elapsedTime: "00m 08s",
      totalTokens: 2150,
      confidenceScore: 69.0,
      draftArtifact: {
        title: "RAG Architecture Analysis",
        sections: [
          {
            heading: "Summary",
            content: "Retrieval-augmented generation pairs dense retrieval with LLM synthesis.",
            contributorRole: "writer",
            status: "drafted",
          },
          {
            heading: "Limitations",
            content: "No external research was performed.",
            contributorRole: "writer",
            status: "drafted",
          },
        ],
      },
    };

    const extracted = extractFinalResponse(workflowResponse);
    assert.equal(extracted.hasAnswer, true);
    assert.equal(extracted.title, "RAG Architecture Analysis");
    assert.ok(extracted.markdown.includes("## Summary"));
    assert.ok(extracted.markdown.includes("Retrieval-augmented generation"));
    assert.equal(extracted.isVerified, false);
    assert.equal(extracted.confidenceScore, 69.0);
  });

  test("2. Prefers persisted artifact markdownContent when available and preserves metadata", () => {
    const workflowResponse = {
      id: "wf-art-1",
      title: "Report",
      objective: "Generate report",
      status: "completed",
      confidenceScore: 100,
      draftArtifact: {
        title: "Report",
        sections: [
          {
            heading: "Overview",
            content: "Summary content",
            contributorRole: "writer",
            status: "verified",
          },
        ],
      },
    };
    const artifactsResponse = {
      workflowId: "wf-art-1",
      count: 1,
      artifacts: [
        {
          id: "art-wf-art-1",
          workflowId: "wf-art-1",
          title: "Verified Technical Report",
          sections: workflowResponse.draftArtifact.sections,
          markdownContent: "# Verified Technical Report\n\nComplete markdown body.",
          verifiedStatus: "verified",
          createdAt: "2026-12-01T00:00:00Z",
        },
      ],
    };

    const extracted = extractFinalResponse(workflowResponse, artifactsResponse);
    assert.equal(extracted.hasAnswer, true);
    assert.equal(extracted.markdown, "# Verified Technical Report\n\nComplete markdown body.");
    assert.equal(extracted.artifacts.length, 1);
    assert.equal(extracted.isVerified, true);
  });

  test("3. Missing final output returns hasAnswer=false and never fabricates from agent snippets", () => {
    const emptyResponse = {
      id: "wf-empty",
      title: "Empty Run",
      objective: "Test empty output",
      status: "completed",
      confidenceScore: 0,
      draftArtifact: {
        title: "Empty Run",
        sections: [],
      },
      agents: {
        writer: {
          role: "writer",
          state: "completed",
          outputSnippet: "Snippet should not be promoted to fake final answer",
        },
      },
    };

    const extracted = extractFinalResponse(emptyResponse, { workflowId: "wf-empty", artifacts: [], count: 0 });
    assert.equal(extracted.hasAnswer, false);
    assert.equal(extracted.markdown, "");
  });

  test("4. Polling completes immediately when backend returns completed status", async () => {
    let pollCalls = 0;
    const initial = { id: "wf-sync", status: "completed", draftArtifact: { title: "Done", sections: [] } };
    const finalRes = await runWithPolling({
      initialResponse: initial,
      getWorkflow: async () => {
        pollCalls += 1;
        return initial;
      },
    });
    assert.equal(pollCalls, 0);
    assert.equal(finalRes.id, "wf-sync");
  });

  test("5. Polling fetches workflow status until completion and respects cancellation", async () => {
    let polls = 0;
    const progressStages = [];
    const finalRes = await runWithPolling({
      initialResponse: { id: "wf-poll", status: "in_progress", activeStage: "Stage 1" },
      getWorkflow: async (id) => {
        polls += 1;
        assert.equal(id, "wf-poll");
        if (polls < 2) {
          return { id, status: "in_progress", activeStage: "Stage 3: Analyst" };
        }
        return {
          id,
          status: "completed",
          activeStage: "Mission Completed",
          draftArtifact: {
            title: "Done",
            sections: [{ heading: "Summary", content: "Ready", contributorRole: "writer", status: "drafted" }],
          },
        };
      },
      onProgress: (res) => progressStages.push(res.activeStage),
      pollIntervalMs: 1,
      waitImpl: async () => {},
    });

    assert.equal(polls, 2);
    assert.deepEqual(progressStages, ["Stage 3: Analyst", "Mission Completed"]);
    assert.equal(finalRes.status, "completed");

    // Cancellation stops polling before requesting
    let cancelledPolls = 0;
    await runWithPolling({
      initialResponse: { id: "wf-cancel", status: "in_progress" },
      getWorkflow: async () => {
        cancelledPolls += 1;
        return { id: "wf-cancel", status: "in_progress" };
      },
      shouldStop: () => true,
      waitImpl: async () => {},
    });
    assert.equal(cancelledPolls, 0);
  });

  test("6. Polling timeout throws an explicit timeout error", async () => {
    await assert.rejects(
      runWithPolling({
        initialResponse: { id: "wf-timeout", status: "in_progress" },
        getWorkflow: async () => ({ id: "wf-timeout", status: "in_progress" }),
        maxPolls: 2,
        waitImpl: async () => {},
      }),
      /timed out/i
    );
  });

  test("7. Failure formatter distinguishes failed stages, timeouts, network, and auth expiry", () => {
    const stageFailure = formatWorkflowFailure({
      status: "failed",
      activeStage: "Failed at writer",
      agents: {
        writer: { state: "failed", stateDescription: "STRUCTURED_OUTPUT_REJECTED" },
      },
    });
    assert.equal(stageFailure.kind, "failed");
    assert.ok(stageFailure.message.includes("Failed at writer"));
    assert.ok(stageFailure.message.includes("STRUCTURED_OUTPUT_REJECTED"));

    const timeoutFailure = formatWorkflowFailure(new Error("Request timed out waiting for backend"));
    assert.equal(timeoutFailure.kind, "timeout");

    const networkFailure = formatWorkflowFailure(new TypeError("Failed to fetch"));
    assert.equal(networkFailure.kind, "network");

    const authFailure = formatWorkflowFailure(new Error("Your session expired. Sign in again."));
    assert.equal(authFailure.kind, "auth");
  });

  test("8. Stage label mapper reflects actual backend agent/stage status", () => {
    assert.equal(
      mapWorkflowStageLabel("Stage 2", { researcher: { state: "working" } }),
      "Researching relevant information…"
    );
    assert.equal(mapWorkflowStageLabel("Stage 4: Compilation"), "Preparing the response…");
    assert.equal(mapWorkflowStageLabel("Stage 5: Verification & Fact Audit"), "Reviewing the output…");
  });

  test("9. Chat-first CommandWorkspace, expandable details, and Workflows separation are wired", () => {
    const commandSrc = readFileSync(join(SRC_ROOT, "components", "command", "CommandWorkspace.tsx"), "utf8");
    const sidebarSrc = readFileSync(join(SRC_ROOT, "components", "layout", "Sidebar.tsx"), "utf8");
    const workflowsSrc = readFileSync(join(SRC_ROOT, "components", "workflows", "WorkflowWorkspace.tsx"), "utf8");

    assert.ok(commandSrc.includes("What can I help you with today?"));
    assert.ok(commandSrc.includes("Ask IntelliFlow to research, analyze, write, code or automate your work."));
    assert.ok(commandSrc.includes("View execution details"));
    assert.ok(commandSrc.includes("MarkdownRenderer"));

    assert.ok(sidebarSrc.includes('label: "Chat"'));
    assert.ok(sidebarSrc.includes('label: "Workflows"'));

    assert.ok(workflowsSrc.includes("WorkflowCanvas"));
    assert.ok(workflowsSrc.includes("listRecentWorkflows"));
    assert.ok(workflowsSrc.includes("getWorkflowArtifacts"));
    assert.ok(!workflowsSrc.includes("TEMPLATE_WORKFLOWS"));
  });

  test("10. Frontend surfaces Planner schema failure and supports real Retry & Edit prompt recovery", () => {
    const schemaFail = formatWorkflowFailure({
      status: "failed",
      activeStage: "Failed at planner",
      agents: {
        planner: {
          state: "failed",
          stateDescription: "SCHEMA_VALIDATION_ERROR: subtasks.0.target_agent: Input should be 'researcher', 'analyst', 'writer' or 'reviewer'",
        },
      },
    });
    assert.equal(schemaFail.kind, "failed");
    assert.ok(schemaFail.message.includes("Failed at planner"));
    assert.ok(schemaFail.message.includes("SCHEMA_VALIDATION_ERROR"));

    const commandSrc = readFileSync(join(SRC_ROOT, "components", "command", "CommandWorkspace.tsx"), "utf8");
    // Real retry resets stale workflowResponse/extracted and invokes startTask again
    assert.ok(commandSrc.includes("onClick={() => void executePromptTurn(turn.prompt, turn.id)}"));
    assert.ok(commandSrc.includes("workflowResponse: null"));
    assert.ok(commandSrc.includes("Edit prompt"));
    assert.ok(commandSrc.includes("handleCancelActiveRequest"));
    // Compact suggestions (4 items rather than 6 heavy cards)
    assert.ok(!commandSrc.includes("Summarize a document"));

    const activitySrc = readFileSync(join(SRC_ROOT, "components", "activity", "ActivityWorkspace.tsx"), "utf8");
    assert.ok(activitySrc.includes('rawStatus === "completed"'));
    assert.ok(activitySrc.includes(': "idle"'));
  });

  test("11. Chat workspace routes through sendChatMessage and supports direct_chat responses", () => {
    const apiSrc = readFileSync(join(SRC_ROOT, "lib", "api.ts"), "utf8");
    const runnerSrc = readFileSync(join(SRC_ROOT, "lib", "useWorkflowRunner.ts"), "utf8");
    const commandSrc = readFileSync(join(SRC_ROOT, "components", "command", "CommandWorkspace.tsx"), "utf8");

    assert.ok(apiSrc.includes("sendChatMessage"));
    assert.ok(apiSrc.includes('"/api/v1/chat"'));
    assert.ok(runnerSrc.includes('chatRes.mode === "direct_chat"'));
    assert.ok(commandSrc.includes('turn.mode === "direct_chat"'));
    assert.ok(commandSrc.includes("Direct AI"));
  });

  test("12. Direct Chat is not misclassified as cancelled, and timeout/429/cancel/cleanup are distinct", () => {
    const commandSrc = readFileSync(join(SRC_ROOT, "components", "command", "CommandWorkspace.tsx"), "utf8");
    const runnerSrc = readFileSync(join(SRC_ROOT, "lib", "useWorkflowRunner.ts"), "utf8");

    // Must check explicit result.cancelled rather than (!result.workflowResponse && !result.errorMessage)
    assert.ok(commandSrc.includes("if (result.cancelled)"));
    assert.ok(!commandSrc.includes("if (!result.workflowResponse && !result.errorMessage)"));

    // Duplicate-submit protection, intentional cancel, and unmount cleanup preserved
    assert.ok(runnerSrc.includes("if (inFlightRef.current)"));
    assert.ok(runnerSrc.includes("unmountedRef.current = true"));
    assert.ok(runnerSrc.includes("abortControllerRef.current?.abort()"));
    assert.ok(runnerSrc.includes("cancelled: false"));
    assert.ok(runnerSrc.includes("cancelled: true"));

    // Distinct error classification in formatWorkflowFailure
    const abortErr = new DOMException("The operation was aborted.", "AbortError");
    const cancelRes = formatWorkflowFailure(abortErr);
    assert.equal(cancelRes.kind, "cancelled");
    assert.ok(cancelRes.message.includes("cancelled"));

    const timeoutRes = formatWorkflowFailure(new Error("Request timed out waiting for the IntelliFlow backend."));
    assert.equal(timeoutRes.kind, "timeout");
    assert.ok(timeoutRes.message.includes("timed out"));

    const rateRes = formatWorkflowFailure(new Error("AI provider rate limit reached (HTTP 429). Wait a moment and retry."));
    assert.equal(rateRes.kind, "rate_limit");
    assert.ok(rateRes.message.includes("rate limit"));

    const netRes = formatWorkflowFailure(new TypeError("Failed to fetch"));
    assert.equal(netRes.kind, "network");
  });

  test("13. Conversation restoration, unified Activity feed, and live refresh triggers are wired", () => {
    const apiSrc = readFileSync(join(SRC_ROOT, "lib", "api.ts"), "utf8");
    const commandSrc = readFileSync(join(SRC_ROOT, "components", "command", "CommandWorkspace.tsx"), "utf8");
    const activitySrc = readFileSync(join(SRC_ROOT, "components", "activity", "ActivityWorkspace.tsx"), "utf8");
    const dashboardSrc = readFileSync(join(SRC_ROOT, "app", "dashboard", "page.tsx"), "utf8");

    assert.ok(apiSrc.includes("listConversations"));
    assert.ok(apiSrc.includes("getConversation"));
    assert.ok(apiSrc.includes("listActivityFeed"));
    assert.ok(apiSrc.includes("recordCancelledChat"));

    assert.ok(commandSrc.includes("hydrateTurnsFromConversation"));
    assert.ok(commandSrc.includes("ACTIVE_CONV_STORAGE_KEY"));
    assert.ok(commandSrc.includes("loadPersistedConversation"));
    assert.ok(commandSrc.includes("onHistoryUpdated"));

    assert.ok(activitySrc.includes("listActivityFeed"));
    assert.ok(activitySrc.includes('rawStatus === "cancelled"'));
    assert.ok(activitySrc.includes("Persisted Timeline Events"));

    assert.ok(dashboardSrc.includes("historyVersion"));
    assert.ok(dashboardSrc.includes("refreshKey={historyVersion}"));
  });
});
