"use client";

import React, { useState } from "react";
import { ChevronDownIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

export interface FaqItem {
  question: string;
  answer: string;
}

const DEFAULT_FAQS: FaqItem[] = [
  {
    question: "How does IntelliFlow orchestrate the five specialized agents?",
    answer:
      "IntelliFlow executes workflows through a sequential dependency chain: Planner, Researcher, Analyst, Writer, and Reviewer. Each stage passes structured context to the next stage while recording timing, token usage, and state transitions.",
  },
  {
    question: "Do I need to configure workflows manually just to ask a question?",
    answer:
      "No. The default workspace is a simple AI Chat experience. Type a prompt, press Enter, and read the Markdown response directly — while the five-agent execution details remain one click away when you want to inspect them.",
  },
  {
    question: "How are user accounts and workflow API requests secured?",
    answer:
      "Authentication uses Supabase Auth with email confirmation. Protected dashboard routes require an active session, and every backend workflow API call attaches the user's session JWT bearer token with automatic single-retry refresh on expiration.",
  },
  {
    question: "What happens if a workflow stage fails or the backend is unreachable?",
    answer:
      "Live FastAPI health telemetry monitors /api/v1/health. If a stage fails or times out, fault isolation preserves partial diagnostics, surfaces the exact failure reason in Chat and Workflows, and allows safe retry without duplicating submissions.",
  },
  {
    question: "Does IntelliFlow support both light and dark themes?",
    answer:
      "Yes. Both the public site and the authenticated workspace support the white-first light theme and true deep-black dark theme with a persistent theme switcher.",
  },
];

export function FaqAccordion({ items = DEFAULT_FAQS }: { items?: FaqItem[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <div className="divide-y divide-rule rounded-xl border border-rule bg-surface overflow-hidden">
      {items.map((item, idx) => {
        const isOpen = openIndex === idx;
        return (
          <div key={item.question}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() => setOpenIndex(isOpen ? null : idx)}
              className="w-full px-6 py-4.5 text-left flex items-center justify-between gap-4 hover:bg-surface-elevated/70 transition-colors cursor-pointer"
            >
              <span className="text-sm sm:text-base font-medium text-ink">
                {item.question}
              </span>
              <ChevronDownIcon
                className={cn(
                  "w-4 h-4 text-ink-muted shrink-0 transition-transform duration-200",
                  isOpen && "rotate-180 text-coral"
                )}
              />
            </button>
            {isOpen && (
              <div className="px-6 pb-5 text-sm text-ink-muted leading-relaxed">
                {item.answer}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
