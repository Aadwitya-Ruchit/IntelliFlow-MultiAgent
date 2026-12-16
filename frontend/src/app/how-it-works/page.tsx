import type { Metadata } from "next";
import Link from "next/link";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { AgentPipelineVisualizer } from "@/components/agents/AgentPipelineVisualizer";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { Button } from "@/components/ui/Button";
import { ArrowRightIcon, CheckCircleIcon } from "@/components/ui/Icons";

export const metadata: Metadata = {
  title: "How It Works",
  description:
    "Understand how IntelliFlow processes a prompt sequentially through Planner, Researcher, Analyst, Writer, and Reviewer with Supabase JWT authentication.",
};

const ARCHITECTURE_FLOW = [
  {
    step: "01",
    title: "Authenticate & Send Prompt",
    detail:
      "Sign in via Supabase Auth and enter a goal in Chat. The client attaches your session JWT to POST /api/v1/workflows.",
  },
  {
    step: "02",
    title: "Sequential Five-Agent Pipeline",
    detail:
      "The FastAPI WorkflowEngine runs Planner → Researcher → Analyst → Writer → Reviewer in sequence, passing structured state downstream.",
  },
  {
    step: "03",
    title: "Read Answer & Inspect Artifacts",
    detail:
      "Read the formatted Markdown answer directly in Chat, download generated artifacts, or inspect stage-level traces in Workflows.",
  },
];

export default function HowItWorksPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketingNavbar />

      <main className="flex-1">
        {/* Intro */}
        <section className="relative border-b border-rule overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 raycast-ambient-coral" />
          <div className="relative mx-auto max-w-6xl px-5 sm:px-6 py-16 sm:py-24 space-y-6 animate-in-subtle">
            <span className="inline-flex items-center gap-2 rounded-full border border-rule-strong bg-surface px-3 py-1 font-mono text-[11px] uppercase tracking-[0.14em] text-cyan">
              Sequential Architecture
            </span>

            <h1 className="text-4xl sm:text-5xl font-semibold leading-[1.08] tracking-[-0.03em] text-ink max-w-3xl">
              One ordered pipeline from prompt to audited output.
            </h1>

            <p className="text-base sm:text-lg text-ink-muted leading-relaxed max-w-2xl">
              Five deterministic stages keep scoping, evidence, analysis, drafting, and audit strictly accountable.
            </p>
          </div>
        </section>

        {/* 3-Step High-Level Lifecycle */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-14 sm:py-20 space-y-14">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {ARCHITECTURE_FLOW.map((item, idx) => (
              <ScrollReveal key={item.step} variant="fade-up" delayMs={idx * 80}>
                <SpotlightCard className="h-full space-y-3">
                  <span className="inline-block font-mono text-xs font-semibold text-coral">
                    Step {item.step}
                  </span>
                  <h2 className="text-lg font-bold tracking-tight text-ink">{item.title}</h2>
                  <p className="text-sm text-ink-muted leading-relaxed">{item.detail}</p>
                </SpotlightCard>
              </ScrollReveal>
            ))}
          </div>

          {/* Interactive 5-Agent Visualizer */}
          <ScrollReveal variant="scale-mask" className="space-y-4">
            <div className="space-y-2">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-coral">
                Interactive Stage Explorer
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                Inspect each agent in the sequential chain
              </h2>
            </div>
            <AgentPipelineVisualizer />
          </ScrollReveal>
        </section>

        {/* Fault Isolation & Honesty */}
        <section className="border-t border-rule bg-canvas-subtle/60">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <ScrollReveal variant="slide-left" className="lg:col-span-5 space-y-3">
              <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-emerald">
                Reliability Model
              </span>
              <h2 className="text-3xl font-bold tracking-tight text-ink">
                Built with timeouts, fault isolation, and honest verification.
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                When an upstream model provider or stage fails, the engine halts downstream work safely, records sanitized diagnostics, and surfaces the exact failed stage in the UI.
              </p>
            </ScrollReveal>

            <ScrollReveal variant="slide-right" delayMs={100} className="lg:col-span-7 rounded-xl border border-rule bg-surface p-6 space-y-4">
              {[
                "Sequential state propagation prevents later stages from inventing missing context.",
                "Execution timeouts protect against stalled provider calls.",
                "Artifact sections are marked 'Verified' only when Reviewer checks succeed.",
                "Persisted workflows and artifacts can be revisited via GET /api/v1/workflows.",
              ].map((line) => (
                <div key={line} className="flex items-start gap-3 text-sm text-ink">
                  <CheckCircleIcon className="w-4 h-4 text-emerald shrink-0 mt-0.5" />
                  <span>{line}</span>
                </div>
              ))}

              <div className="pt-4 border-t border-rule flex flex-wrap gap-3">
                <Link href="/signup">
                  <Button variant="primary" size="md" icon={<ArrowRightIcon className="w-3.5 h-3.5" />}>
                    Get Started
                  </Button>
                </Link>
                <Link href="/features">
                  <Button variant="secondary" size="md">
                    Explore Features
                  </Button>
                </Link>
              </div>
            </ScrollReveal>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
