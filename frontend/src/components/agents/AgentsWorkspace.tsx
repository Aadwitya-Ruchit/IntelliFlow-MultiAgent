"use client";

import React, { useState } from "react";
import {
  AgentsIcon,
  SearchIcon,
  CodeIcon,
} from "@/components/ui/Icons";
import { Badge } from "@/components/ui/Badge";
import { AgentCharacter } from "@/components/workforce/AgentCharacter";
import { AgentEntity } from "@/types";
import { AgentRole } from "@/types/workforce";
import { cn } from "@/lib/utils";

interface PipelineAgentSpec extends AgentEntity {
  roleKey: AgentRole;
  stageOrder: string;
}

const SEQUENTIAL_FLEET: PipelineAgentSpec[] = [
  {
    id: "agent-planner",
    roleKey: "planner",
    stageOrder: "Stage 01",
    name: "Architect (Planner)",
    role: "Intent Deconstruction & Sequential Planning",
    description:
      "First stage in the sequential WorkflowEngine. Parses the user's goal prompt into ordered objectives, research criteria, and execution constraints.",
    model: "Configured Provider Model",
    status: "active",
    tools: ["goal_deconstructor", "constraint_mapper", "stage_router"],
    totalExecutions: 1,
    avgLatencyMs: 380,
    successRate: 100,
    lastActive: "Pipeline Stage 1",
    systemPromptPreview:
      "Deconstruct the user's objective into bounded subtasks and produce structured planning context for downstream discovery.",
  },
  {
    id: "agent-researcher",
    roleKey: "researcher",
    stageOrder: "Stage 02",
    name: "Scout (Researcher)",
    role: "Grounded Discovery & Evidence Collection",
    description:
      "Second stage in the chain. Consumes the Planner's breakdown to collect structured domain facts, observations, and source references.",
    model: "Configured Provider Model",
    status: "active",
    tools: ["evidence_collector", "source_indexer", "fact_extractor"],
    totalExecutions: 1,
    avgLatencyMs: 1120,
    successRate: 100,
    lastActive: "Pipeline Stage 2",
    systemPromptPreview:
      "Gather verifiable observations and structured source items aligned with the Planner's task decomposition.",
  },
  {
    id: "agent-analyst",
    roleKey: "analyst",
    stageOrder: "Stage 03",
    name: "Synthesizer (Analyst)",
    role: "Comparative Evaluation & Matrix Synthesis",
    description:
      "Third stage in the chain. Cross-examines Researcher evidence to surface patterns, trade-offs, quantitative takeaways, and open risks.",
    model: "Configured Provider Model",
    status: "active",
    tools: ["pattern_synthesizer", "tradeoff_matrix", "risk_evaluator"],
    totalExecutions: 1,
    avgLatencyMs: 860,
    successRate: 100,
    lastActive: "Pipeline Stage 3",
    systemPromptPreview:
      "Synthesize upstream findings into structured analytical insights, comparisons, and risk assessments without fabricating figures.",
  },
  {
    id: "agent-writer",
    roleKey: "writer",
    stageOrder: "Stage 04",
    name: "Scribe (Writer)",
    role: "Structured Deliverable & Markdown Compilation",
    description:
      "Fourth stage in the chain. Compiles the Planner outline, Researcher evidence, and Analyst synthesis into sectioned Markdown deliverables.",
    model: "Configured Provider Model",
    status: "active",
    tools: ["section_composer", "markdown_compiler", "attribution_tagger"],
    totalExecutions: 1,
    avgLatencyMs: 950,
    successRate: 100,
    lastActive: "Pipeline Stage 4",
    systemPromptPreview:
      "Author clear, well-structured artifact sections grounded strictly in upstream Planner, Researcher, and Analyst context.",
  },
  {
    id: "agent-reviewer",
    roleKey: "reviewer",
    stageOrder: "Stage 05",
    name: "Validator (Reviewer)",
    role: "Consistency Check & Verification Audit",
    description:
      "Final stage in the chain. Audits the Writer's draft against upstream evidence, flags unsupported claims, and sets honest section verification states.",
    model: "Configured Provider Model",
    status: "active",
    tools: ["claim_auditor", "consistency_checker", "verification_gate"],
    totalExecutions: 1,
    avgLatencyMs: 520,
    successRate: 100,
    lastActive: "Pipeline Stage 5",
    systemPromptPreview:
      "Audit every drafted section for consistency and evidence support before certifying verification status.",
  },
];

export function AgentsWorkspace() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAgentId, setSelectedAgentId] = useState<string>(SEQUENTIAL_FLEET[0].id);

  const filteredAgents = SEQUENTIAL_FLEET.filter(
    (a) =>
      a.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.role.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.tools.some((t) => t.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const selectedAgent =
    SEQUENTIAL_FLEET.find((a) => a.id === selectedAgentId) || SEQUENTIAL_FLEET[0];

  return (
    <div className="flex flex-col min-h-[600px] space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rule">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <AgentsIcon className="w-5 h-5 text-coral" />
            <h1 className="text-lg font-bold tracking-tight text-ink">
              Sequential Agent Fleet
            </h1>
            <span className="text-xs font-mono text-ink-muted bg-canvas px-2 py-0.5 rounded-full border border-rule">
              {SEQUENTIAL_FLEET.length} Sequential Stages
            </span>
          </div>
          <p className="text-xs text-ink-muted mt-1">
            Five specialized roles orchestrated sequentially by the FastAPI WorkflowEngine: Planner → Researcher → Analyst → Writer → Reviewer.
          </p>
        </div>

        <div className="relative">
          <SearchIcon className="w-3.5 h-3.5 text-ink-faint absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Filter agents by name, role, or capability"
            placeholder="Filter by role or capability..."
            className="bg-canvas text-xs text-ink placeholder:text-ink-faint border border-rule-strong rounded-lg pl-8 pr-3 py-1.5 focus:outline-none focus:border-coral w-full sm:w-64"
          />
        </div>
      </div>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
        {/* Directory List */}
        <div className="lg:col-span-7 rounded-xl border border-rule bg-surface flex flex-col min-h-0 overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 border-b border-rule bg-surface-elevated text-[11px] font-mono uppercase tracking-wider text-ink-muted font-semibold flex items-center justify-between">
            <span>Ordered Pipeline Directory</span>
            <span>{filteredAgents.length} matching</span>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-rule">
            {filteredAgents.map((agent) => {
              const isSelected = agent.id === selectedAgentId;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => setSelectedAgentId(agent.id)}
                  className={cn(
                    "w-full p-4 transition-colors cursor-pointer text-left space-y-2 border-l-2",
                    isSelected
                      ? "bg-surface-elevated border-l-coral"
                      : "hover:bg-surface-elevated/60 border-l-transparent"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <AgentCharacter role={agent.roleKey} state="completed" size="sm" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-semibold text-xs sm:text-sm text-ink truncate">
                            {agent.name}
                          </span>
                          <span className="text-[10px] font-mono text-cyan bg-cyan-soft px-1.5 py-0.5 rounded-full border border-cyan/30">
                            {agent.stageOrder}
                          </span>
                        </div>
                        <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">
                          {agent.role}
                        </p>
                      </div>
                    </div>

                    <Badge variant="success" size="sm" dot>
                      Ready
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] font-mono text-ink-muted">
                    {agent.tools.map((tool) => (
                      <span
                        key={tool}
                        className="px-1.5 py-0.5 rounded-sm bg-canvas border border-rule text-ink-muted"
                      >
                        {tool}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Agent Inspector */}
        <div className="lg:col-span-5 rounded-xl border border-rule bg-surface flex flex-col min-h-0 overflow-hidden shadow-sm">
          <div className="px-4 py-2.5 border-b border-rule bg-surface-elevated flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">
              Stage Specifications
            </span>
            <Badge variant="info" size="sm">
              {selectedAgent.stageOrder}
            </Badge>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs font-mono">
            <div className="flex items-start gap-3 pb-3 border-b border-rule">
              <AgentCharacter role={selectedAgent.roleKey} state="working" size="md" />
              <div className="space-y-1">
                <div className="text-[10px] text-ink-faint uppercase">Specialist Role</div>
                <h3 className="text-sm font-semibold text-ink font-sans">
                  {selectedAgent.name}
                </h3>
                <p className="text-xs text-ink-muted font-sans leading-relaxed">
                  {selectedAgent.description}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] text-ink-faint uppercase">Stage Capabilities</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {selectedAgent.tools.map((tool) => (
                  <div
                    key={tool}
                    className="p-2 rounded-lg bg-canvas border border-rule flex items-center gap-1.5 text-ink text-[11px]"
                  >
                    <CodeIcon className="w-3.5 h-3.5 text-coral shrink-0" />
                    <span className="truncate">{tool}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[10px] text-ink-faint uppercase">Execution Directive</div>
              <div className="p-3 rounded-lg bg-surface border border-rule text-ink text-xs leading-relaxed font-sans">
                {selectedAgent.systemPromptPreview}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-surface-elevated border border-rule text-[11px] font-sans text-ink-muted leading-relaxed">
              Orchestration note: This agent executes sequentially inside the backend pipeline and depends on validated state from upstream stages.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
