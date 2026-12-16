/**
 * Pure workflow mapping, final response extraction, and polling helpers for Chat & Workflows.
 */

export function mapWorkflowStageLabel(activeStage = "", agents = null) {
  const stageText = String(activeStage || "").toLowerCase();

  if (agents && typeof agents === "object") {
    const order = [
      ["planner", "Planning the task…"],
      ["researcher", "Researching relevant information…"],
      ["analyst", "Analyzing results…"],
      ["writer", "Preparing the response…"],
      ["reviewer", "Reviewing the output…"],
    ];

    for (const [role, label] of order) {
      const state = agents[role]?.state;
      if (state === "working" || state === "planning" || state === "thinking") {
        return label;
      }
    }
  }

  if (stageText.includes("stage 1") || stageText.includes("plan") || stageText.includes("intent")) {
    return "Planning the task…";
  }
  if (stageText.includes("stage 2") || stageText.includes("research") || stageText.includes("discovery")) {
    return "Researching relevant information…";
  }
  if (stageText.includes("stage 3") || stageText.includes("analy")) {
    return "Analyzing results…";
  }
  if (stageText.includes("stage 4") || stageText.includes("writ") || stageText.includes("compil")) {
    return "Preparing the response…";
  }
  if (stageText.includes("stage 5") || stageText.includes("review") || stageText.includes("audit")) {
    return "Reviewing the output…";
  }

  return activeStage || "Processing request…";
}

function formatSectionsAsMarkdown(sections) {
  if (!Array.isArray(sections) || sections.length === 0) return "";
  return sections
    .filter((s) => s && (String(s.heading || "").trim() || String(s.content || "").trim()))
    .map((s) => {
      const heading = String(s.heading || "").trim();
      const content = String(s.content || "").trim();
      return heading ? `## ${heading}\n\n${content}` : content;
    })
    .filter(Boolean)
    .join("\n\n");
}

export function extractFinalResponse(workflowResponse, artifactsResponse = null) {
  if (!workflowResponse || typeof workflowResponse !== "object") {
    return {
      hasAnswer: false,
      title: "",
      markdown: "",
      sections: [],
      artifacts: [],
      isVerified: false,
      confidenceScore: 0,
    };
  }

  const responseSections = Array.isArray(workflowResponse.draftArtifact?.sections)
    ? workflowResponse.draftArtifact.sections
    : [];

  const artifacts = Array.isArray(artifactsResponse?.artifacts)
    ? artifactsResponse.artifacts
    : [];

  const primaryArtifact = artifacts.find(
    (art) =>
      art &&
      ((typeof art.markdownContent === "string" && art.markdownContent.trim().length > 0) ||
        (Array.isArray(art.sections) && art.sections.length > 0))
  );

  const effectiveSections =
    responseSections.length > 0
      ? responseSections
      : Array.isArray(primaryArtifact?.sections)
      ? primaryArtifact.sections
      : [];

  let markdown = "";
  if (typeof primaryArtifact?.markdownContent === "string" && primaryArtifact.markdownContent.trim()) {
    markdown = primaryArtifact.markdownContent.trim();
  } else if (effectiveSections.length > 0) {
    markdown = formatSectionsAsMarkdown(effectiveSections);
  }

  const title =
    workflowResponse.draftArtifact?.title ||
    primaryArtifact?.title ||
    workflowResponse.title ||
    "";

  const isVerified =
    (effectiveSections.length > 0 &&
      effectiveSections.every((sec) => sec?.status === "verified")) ||
    primaryArtifact?.verifiedStatus === "verified";

  return {
    hasAnswer: markdown.trim().length > 0,
    title,
    markdown,
    sections: effectiveSections,
    artifacts,
    isVerified,
    confidenceScore: Number(workflowResponse.confidenceScore ?? 0),
  };
}

export function formatWorkflowFailure(source) {
  if (source instanceof Error) {
    const msg = source.message || "Workflow execution failed.";
    const isTimeout = /timed?\s*out/i.test(msg);
    const isCancelled = source.name === "AbortError" || /\b(?:cancelled|canceled|aborted)\b/i.test(msg);
    const isAuth = /sign in|session expired|unauthorized|401/i.test(msg);
    const isRateLimit = /rate\s*limit|429/i.test(msg);
    const isNetwork = /failed to fetch|network|connection|econnrefused/i.test(msg);

    return {
      kind: isTimeout
        ? "timeout"
        : isCancelled
        ? "cancelled"
        : isAuth
        ? "auth"
        : isRateLimit
        ? "rate_limit"
        : isNetwork
        ? "network"
        : "error",
      message: isTimeout
        ? "The request timed out while waiting for the IntelliFlow backend. You can retry safely."
        : isCancelled
        ? "Request cancelled before completion. Retry to run again."
        : isAuth
        ? "Your session expired. Sign in again to continue."
        : isRateLimit
        ? msg
        : isNetwork
        ? "Could not connect to the IntelliFlow backend server. Verify the backend is running and try again."
        : msg,
    };
  }

  if (source && typeof source === "object") {
    const stage = source.activeStage || "Execution Failed";
    let detail = "";

    if (source.agents && typeof source.agents === "object") {
      for (const member of Object.values(source.agents)) {
        if (member && member.state === "failed" && member.stateDescription) {
          detail = member.stateDescription;
          break;
        }
      }
    }

    if (!detail && Array.isArray(source.activityEvents)) {
      const lastEvent = [...source.activityEvents]
        .reverse()
        .find((ev) => ev && ev.message);
      if (lastEvent) {
        detail = lastEvent.message;
      }
    }

    const isTimeout = /timed?\s*out/i.test(String(stage));
    return {
      kind: isTimeout ? "timeout" : "failed",
      message: detail ? `${stage}: ${detail}` : String(stage),
    };
  }

  return {
    kind: "error",
    message: "Workflow execution failed.",
  };
}

export async function runWithPolling({
  initialResponse,
  getWorkflow,
  shouldStop = () => false,
  onProgress,
  pollIntervalMs = 1500,
  maxPolls = 40,
  waitImpl = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}) {
  let current = initialResponse;
  if (!current || current.status !== "in_progress") {
    return current;
  }

  for (let i = 0; i < maxPolls; i += 1) {
    if (shouldStop()) return current;
    await waitImpl(pollIntervalMs);
    if (shouldStop()) return current;

    current = await getWorkflow(current.id);
    onProgress?.(current);

    if (current.status !== "in_progress") {
      return current;
    }
  }

  throw new Error("Request timed out while waiting for workflow completion.");
}
