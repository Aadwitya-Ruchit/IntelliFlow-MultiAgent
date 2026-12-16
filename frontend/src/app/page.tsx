import React from "react";
import Link from "next/link";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { ProductPreview } from "@/components/marketing/ProductPreview";
import {
  ClosingKeyboardVisual,
  HeroLightStreaks,
  StatementBentoShowcase,
  TripleVisualCards,
  UnifiedSchematicBento,
  WorkflowDocumentBento,
} from "@/components/marketing/StoryShowcases";
import { AgentPipelineVisualizer } from "@/components/agents/AgentPipelineVisualizer";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { Button } from "@/components/ui/Button";
import { ArrowRightIcon } from "@/components/ui/Icons";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketingNavbar />

      <main className="flex-1 overflow-x-hidden">
        {/* 1. Opening Hero — Centered headline + atmospheric coral light streaks, NO dashboard screenshot */}
        <section className="relative min-h-[78vh] sm:min-h-[82vh] flex items-center justify-center px-5 sm:px-6 py-24 sm:py-32">
          <HeroLightStreaks />

          <div className="relative z-10 mx-auto max-w-3xl text-center space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-rule-strong bg-surface/80 px-3.5 py-1 text-[12px] font-mono text-ink-muted">
              <span className="w-1.5 h-1.5 rounded-full bg-coral" />
              <span>AI chat meets five-agent orchestration</span>
            </div>

            <h1 className="text-[42px] sm:text-[64px] font-semibold tracking-[-0.03em] leading-[1.08] text-ink">
              Work flows better with intelligence.
            </h1>

            <p className="mx-auto max-w-xl text-base sm:text-[18px] text-ink-muted leading-relaxed">
              Ask once in natural language. Five specialized agents plan, research, analyze, write, and review every deliverable.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link href="/signup">
                <Button variant="primary" size="lg" icon={<ArrowRightIcon className="w-4 h-4" />}>
                  Get started free
                </Button>
              </Link>
              <Link href="/how-it-works">
                <Button variant="outline" size="lg">
                  Explore architecture
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* 2. Product Showcase #1 — Rising interactive AI Chat workspace window */}
        <section id="chat-showcase" className="py-16 sm:py-24 px-5 sm:px-6">
          <div className="mx-auto max-w-5xl space-y-10 sm:space-y-12">
            <ScrollReveal className="text-center max-w-xl mx-auto space-y-3">
              <h2 className="text-[30px] sm:text-[47px] font-medium tracking-[-0.025em] leading-[1.15] text-ink">
                Ask once. Five specialists deliver.
              </h2>
              <p className="text-sm sm:text-base text-ink-muted">
                Clean conversational responses up front, full multi-stage execution whenever you look inside.
              </p>
            </ScrollReveal>

            <ScrollReveal variant="scale-mask" delayMs={80}>
              <ProductPreview />
            </ScrollReveal>
          </div>
        </section>

        {/* 3. Statement + 2x2 Quiet Hairline Bento */}
        <section className="py-16 sm:py-24 px-5 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <ScrollReveal>
              <StatementBentoShowcase />
            </ScrollReveal>
          </div>
        </section>

        {/* 4. Three Visual Artifact Cards (Research · Analysis · Documents) */}
        <section className="py-16 sm:py-24 px-5 sm:px-6">
          <div className="mx-auto max-w-6xl space-y-10">
            <ScrollReveal className="text-center max-w-lg mx-auto space-y-2.5">
              <h2 className="text-[28px] sm:text-[38px] font-medium tracking-[-0.02em] leading-[1.18] text-ink">
                Built for structured thinking.
              </h2>
              <p className="text-sm sm:text-base text-ink-muted">
                Evidence, tradeoffs, and formatted deliverables produced in one pass.
              </p>
            </ScrollReveal>

            <ScrollReveal variant="scale-mask" delayMs={80}>
              <TripleVisualCards />
            </ScrollReveal>
          </div>
        </section>

        {/* 5. Five-Agent Sequential Pipeline Centerpiece */}
        <section id="agents-showcase" className="py-16 sm:py-24 px-5 sm:px-6">
          <div className="mx-auto max-w-6xl space-y-10">
            <ScrollReveal className="text-center max-w-xl mx-auto space-y-3">
              <h2 className="text-[28px] sm:text-[42px] font-medium tracking-[-0.025em] leading-[1.15] text-ink">
                Five specialists. One coordinated flow.
              </h2>
              <p className="text-sm sm:text-base text-ink-muted">
                Planner, Researcher, Analyst, Writer, and Reviewer operate in strict sequential handoffs.
              </p>
            </ScrollReveal>

            <ScrollReveal variant="scale-mask" delayMs={90}>
              <AgentPipelineVisualizer />
            </ScrollReveal>
          </div>
        </section>

        {/* 6. Workflow Execution & Document Compilation Split */}
        <section id="workflows-showcase" className="py-16 sm:py-24 px-5 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <ScrollReveal>
              <WorkflowDocumentBento />
            </ScrollReveal>
          </div>
        </section>

        {/* 7. Isometric Wireframe Schematic Bento */}
        <section className="py-16 sm:py-24 px-5 sm:px-6">
          <div className="mx-auto max-w-6xl">
            <ScrollReveal variant="scale-mask">
              <UnifiedSchematicBento />
            </ScrollReveal>
          </div>
        </section>

        {/* 8. Closing Keyboard Visual & CTA */}
        <section className="relative py-20 sm:py-28 px-5 sm:px-6">
          <div className="mx-auto max-w-2xl text-center space-y-7">
            <ScrollReveal>
              <ClosingKeyboardVisual />
            </ScrollReveal>

            <ScrollReveal delayMs={70} className="space-y-4">
              <h2 className="text-[32px] sm:text-[47px] font-medium tracking-[-0.025em] leading-[1.14] text-ink">
                Bring your entire workflow into one workspace.
              </h2>
              <p className="text-sm sm:text-base text-ink-muted max-w-md mx-auto">
                Start with a single prompt. Inspect every agent stage and export verified Markdown results.
              </p>
            </ScrollReveal>

            <ScrollReveal delayMs={120} className="flex flex-wrap items-center justify-center gap-3">
              <Link href="/signup">
                <Button variant="primary" size="lg" icon={<ArrowRightIcon className="w-4 h-4" />}>
                  Get started free
                </Button>
              </Link>
              <Link href="/login">
                <Button variant="outline" size="lg">
                  Log in
                </Button>
              </Link>
            </ScrollReveal>
          </div>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
