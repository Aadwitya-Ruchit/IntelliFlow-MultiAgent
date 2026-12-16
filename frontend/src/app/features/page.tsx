import type { Metadata } from "next";
import Link from "next/link";
import { MarketingNavbar } from "@/components/marketing/MarketingNavbar";
import { MarketingFooter } from "@/components/marketing/MarketingFooter";
import { ScrollReveal } from "@/components/motion/ScrollReveal";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { Button } from "@/components/ui/Button";
import {
  ActivityIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  LayersIcon,
  ServerIcon,
  ShieldCheckIcon,
  TerminalIcon,
  WorkflowsIcon,
} from "@/components/ui/Icons";

export const metadata: Metadata = {
  title: "Features",
  description:
    "Explore IntelliFlow's Chat workspace, sequential 5-agent orchestration, Markdown artifact generation, execution audit stream, and JWT-authenticated FastAPI backend.",
};

const CAPABILITY_GROUPS = [
  {
    eyebrow: "01 · AI Chat Workspace",
    title: "Ask in plain language, inspect on demand",
    description:
      "Start directly in a clean AI Chat interface with multiline prompt entry, Markdown rendering, copy/export actions, and optional expandable execution details.",
    icon: TerminalIcon,
    accent: "#FF6363",
    bullets: [
      "Enter to send with Shift + Enter multiline support",
      "Tables, headings, lists, and code blocks rendered cleanly",
      "One-click response copy and Markdown artifact download",
    ],
  },
  {
    eyebrow: "02 · Five-Agent Pipeline",
    title: "Sequential execution across five specialists",
    description:
      "Tasks move sequentially through Planner, Researcher, Analyst, Writer, and Reviewer so downstream stages build on validated upstream context.",
    icon: WorkflowsIcon,
    accent: "#38BDF8",
    bullets: [
      "Deterministic chain: Planner → Researcher → Analyst → Writer → Reviewer",
      "Fault isolation and clear diagnostics if any stage fails",
      "Full visual pipeline preserved inside the Workflows view",
    ],
  },
  {
    eyebrow: "03 · Document & Artifact Output",
    title: "Structured Markdown with honest status states",
    description:
      "Every generated deliverable preserves section attribution and distinguishes unverified drafts from audited outputs rather than fabricating certainty.",
    icon: ShieldCheckIcon,
    accent: "#34D399",
    bullets: [
      "Section-level contributor role tags (@planner through @reviewer)",
      "Clear drafted vs. verified indicators",
      "Persisted workflow artifacts retrievable from the backend",
    ],
  },
  {
    eyebrow: "04 · Audit & Health Telemetry",
    title: "Execution history & live FastAPI monitoring",
    description:
      "Monitor live backend latency via /api/v1/health and inspect chronological workflow runs, token counts, and stage payloads in Activity Log.",
    icon: ActivityIcon,
    accent: "#FBBF24",
    bullets: [
      "Filterable execution history across All, Running, Completed, Failed",
      "Live FastAPI health uplink in navbar and sidebar",
      "Supabase JWT bearer authentication with automatic refresh",
    ],
  },
];

export default function FeaturesPage() {
  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <MarketingNavbar />

      <main className="flex-1">
        {/* Hero */}
        <section className="relative border-b border-rule overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 raycast-ambient-coral" />
          <div className="relative mx-auto max-w-6xl px-5 sm:px-6 py-16 sm:py-24 space-y-6 animate-in-subtle">
            <div className="inline-flex items-center gap-2 rounded-full border border-rule-strong bg-surface px-3 py-1 text-[11px] font-mono uppercase tracking-[0.14em] text-coral">
              <LayersIcon className="w-3.5 h-3.5" />
              <span>Platform Capabilities</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-[3.5rem] font-semibold leading-[1.08] tracking-[-0.03em] text-ink max-w-3xl">
              Built for structured, inspectable AI work.
            </h1>

            <p className="text-base sm:text-lg text-ink-muted leading-relaxed max-w-2xl">
              Natural-language chat on top, five sequential FastAPI specialists underneath.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link href="/signup">
                <Button variant="primary" size="lg" icon={<ArrowRightIcon className="w-4 h-4" />}>
                  Get started
                </Button>
              </Link>
              <Link href="/how-it-works">
                <Button variant="outline" size="lg">
                  How it works
                </Button>
              </Link>
            </div>
          </div>
        </section>

        {/* Capability Grid */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-24">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {CAPABILITY_GROUPS.map((cap, idx) => {
              const Icon = cap.icon;
              return (
                <ScrollReveal key={cap.title} variant="fade-up" delayMs={idx * 80}>
                  <SpotlightCard className="h-full p-6 sm:p-8 flex flex-col justify-between space-y-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                          {cap.eyebrow}
                        </span>
                        <span
                          className="w-9 h-9 rounded-lg flex items-center justify-center border border-rule bg-canvas transition-transform duration-300 group-hover:scale-110"
                          style={{ color: cap.accent }}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                      </div>

                      <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-ink leading-snug">
                        {cap.title}
                      </h2>

                      <p className="text-sm text-ink-muted leading-relaxed">
                        {cap.description}
                      </p>
                    </div>

                    <ul className="space-y-2.5 pt-4 border-t border-rule">
                      {cap.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2.5 text-xs sm:text-sm text-ink">
                          <CheckCircleIcon className="w-4 h-4 text-emerald shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </SpotlightCard>
                </ScrollReveal>
              );
            })}
          </div>
        </section>

        {/* Architecture Guardrails */}
        <section className="border-y border-rule bg-canvas-subtle/60">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <ScrollReveal variant="slide-left" className="lg:col-span-6 space-y-4">
              <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-coral">
                Security &amp; Reliability
              </span>
              <h2 className="text-3xl font-bold tracking-tight text-ink">
                Authenticated execution with honest observability.
              </h2>
              <p className="text-sm text-ink-muted leading-relaxed">
                Every protected API route verifies the active Supabase session JWT, refreshes expired tokens once before failing closed, and isolates workflow errors without masking failures.
              </p>
            </ScrollReveal>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { label: "Supabase JWT", detail: "Bearer token attached to workflow API requests with single-retry refresh.", icon: ShieldCheckIcon, color: "text-emerald" },
                { label: "Health Uplink", detail: "Live FastAPI /api/v1/health latency and environment readout.", icon: ServerIcon, color: "text-cyan" },
                { label: "Persisted Runs", detail: "SQLAlchemy workflow and artifact records scoped per authenticated user.", icon: LayersIcon, color: "text-coral" },
                { label: "Light & Dark UI", detail: "White-first light theme and true deep-black dark theme with reduced-motion support.", icon: TerminalIcon, color: "text-amber" },
              ].map((card, idx) => {
                const Icon = card.icon;
                return (
                  <ScrollReveal key={card.label} variant="fade-up" delayMs={idx * 60}>
                    <SpotlightCard className="p-4 space-y-2 h-full">
                      <Icon className={`w-4 h-4 ${card.color}`} />
                      <h3 className="text-sm font-semibold text-ink">{card.label}</h3>
                      <p className="text-xs text-ink-muted leading-relaxed">{card.detail}</p>
                    </SpotlightCard>
                  </ScrollReveal>
                );
              })}
            </div>
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 sm:px-6 py-16 sm:py-20">
          <ScrollReveal variant="scale-mask">
            <div className="rounded-xl border border-rule-strong bg-surface p-8 sm:p-12 flex flex-col md:flex-row md:items-center justify-between gap-6">
              <div className="space-y-2 max-w-xl">
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink">
                  Ready to try IntelliFlow?
                </h2>
                <p className="text-sm text-ink-muted">
                  Create an account or sign in to start chatting and inspecting five-agent workflows.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link href="/signup">
                  <Button variant="primary" size="lg">
                    Get Started
                  </Button>
                </Link>
                <Link href="/login">
                  <Button variant="outline" size="lg">
                    Sign in
                  </Button>
                </Link>
              </div>
            </div>
          </ScrollReveal>
        </section>
      </main>

      <MarketingFooter />
    </div>
  );
}
