import { AgentRole } from "@/types/workforce";

export interface PipelineStageSpec {
  order: string;
  role: AgentRole;
  title: string;
  codename: string;
  color: string;
  summary: string;
  receives: string;
  produces: string;
  responsibilities: string[];
}

export const SEQUENTIAL_AGENT_STAGES: PipelineStageSpec[] = [
  {
    order: "01",
    role: "planner",
    title: "Planner",
    codename: "PL-01 · Architect",
    color: "#38BDF8",
    summary: "Deconstructs a natural-language objective into bounded subtasks and execution intent.",
    receives: "User goal prompt & execution configuration",
    produces: "Structured task breakdown, focus areas & constraints",
    responsibilities: [
      "Parses natural language objectives and scope",
      "Establishes sequential execution milestones",
      "Hands structured plan context to Researcher",
    ],
  },
  {
    order: "02",
    role: "researcher",
    title: "Researcher",
    codename: "RS-02 · Scout",
    color: "#FF6363",
    summary: "Gathers structured observations, domain findings, and source references guided by the plan.",
    receives: "Planner task decomposition & research targets",
    produces: "Indexed evidence items, source notes & facts",
    responsibilities: [
      "Collects domain context aligned to each sub-goal",
      "Preserves structured evidence references",
      "Passes grounded findings downstream to Analyst",
    ],
  },
  {
    order: "03",
    role: "analyst",
    title: "Analyst",
    codename: "AN-03 · Synthesizer",
    color: "#34D399",
    summary: "Evaluates collected research, identifies trade-offs, and builds comparative insights.",
    receives: "Researcher evidence dataset & plan criteria",
    produces: "Structured analytical patterns, risks & matrices",
    responsibilities: [
      "Cross-references evidence across criteria",
      "Extracts patterns, gaps, and quantitative takeaways",
      "Delivers analytical structure to Writer",
    ],
  },
  {
    order: "04",
    role: "writer",
    title: "Writer",
    codename: "WR-04 · Scribe",
    color: "#FBBF24",
    summary: "Compiles the plan, research evidence, and analysis into a cohesive sectioned artifact.",
    receives: "Planner outline, Researcher facts & Analyst insights",
    produces: "Multi-section draft artifact in structured Markdown",
    responsibilities: [
      "Synthesizes multi-stage findings into clear prose",
      "Organizes deliverables into traceable sections",
      "Submits complete draft artifact to Reviewer",
    ],
  },
  {
    order: "05",
    role: "reviewer",
    title: "Reviewer",
    codename: "RV-05 · Validator",
    color: "#71717A",
    summary: "Audits the compiled draft for consistency, evidence alignment, and verification status.",
    receives: "Writer draft sections & upstream evidence chain",
    produces: "Audited final artifact with truthful verification state",
    responsibilities: [
      "Checks section claims against upstream context",
      "Marks sections verified only when audit checks pass",
      "Finalizes workflow telemetry and confidence score",
    ],
  },
];
