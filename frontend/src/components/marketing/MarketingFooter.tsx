import React from "react";
import Link from "next/link";

export function MarketingFooter() {
  return (
    <footer className="border-t border-rule bg-canvas text-ink">
      <div className="mx-auto max-w-6xl px-5 sm:px-6 py-16">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Brand Column */}
          <div className="col-span-2 sm:col-span-3 lg:col-span-4 space-y-3">
            <Link href="/" className="inline-flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-sm bg-coral/15 border border-coral/35 text-coral flex items-center justify-center"
              >
                <svg viewBox="0 0 16 16" fill="none" className="w-3.5 h-3.5" aria-hidden="true">
                  <path
                    d="M3 4.5h10M3 8h6.5M3 11.5h10"
                    stroke="currentColor"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </svg>
              </span>
              <span className="font-semibold text-[15px] tracking-[-0.015em] text-ink">
                IntelliFlow
              </span>
            </Link>
            <p className="text-[13px] text-ink-muted leading-relaxed max-w-[240px]">
              Multi-agent AI workspace for structured research, analysis, and writing.
            </p>
          </div>

          {/* Product */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-medium text-ink">Product</h3>
            <ul className="space-y-2.5 text-[13px]">
              <li>
                <Link href="/#chat-showcase" className="text-ink-muted hover:text-ink transition-colors">
                  AI Chat
                </Link>
              </li>
              <li>
                <Link href="/#agents-showcase" className="text-ink-muted hover:text-ink transition-colors">
                  Agents
                </Link>
              </li>
              <li>
                <Link href="/#workflows-showcase" className="text-ink-muted hover:text-ink transition-colors">
                  Workflows
                </Link>
              </li>
              <li>
                <Link href="/#unified-showcase" className="text-ink-muted hover:text-ink transition-colors">
                  Unified architecture
                </Link>
              </li>
            </ul>
          </div>

          {/* Capabilities */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-medium text-ink">Capabilities</h3>
            <ul className="space-y-2.5 text-[13px]">
              <li>
                <Link href="/features" className="text-ink-muted hover:text-ink transition-colors">
                  Features
                </Link>
              </li>
              <li>
                <Link href="/#research-showcase" className="text-ink-muted hover:text-ink transition-colors">
                  Research
                </Link>
              </li>
              <li>
                <Link href="/#document-showcase" className="text-ink-muted hover:text-ink transition-colors">
                  Documents
                </Link>
              </li>
              <li>
                <Link href="/how-it-works" className="text-ink-muted hover:text-ink transition-colors">
                  How it works
                </Link>
              </li>
            </ul>
          </div>

          {/* Workspace */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-medium text-ink">Workspace</h3>
            <ul className="space-y-2.5 text-[13px]">
              <li>
                <Link href="/dashboard" className="text-ink-muted hover:text-ink transition-colors">
                  Dashboard
                </Link>
              </li>
              <li>
                <Link href="/login" className="text-ink-muted hover:text-ink transition-colors">
                  Log in
                </Link>
              </li>
              <li>
                <Link href="/signup" className="text-ink-muted hover:text-ink transition-colors">
                  Get started
                </Link>
              </li>
              <li>
                <Link href="/forgot-password" className="text-ink-muted hover:text-ink transition-colors">
                  Reset password
                </Link>
              </li>
            </ul>
          </div>

          {/* Pipeline */}
          <div className="lg:col-span-2 space-y-3">
            <h3 className="text-xs font-medium text-ink">Specialists</h3>
            <ul className="space-y-2 text-[12px] font-mono text-ink-muted">
              <li>Planner</li>
              <li>Researcher</li>
              <li>Analyst</li>
              <li>Writer</li>
              <li>Reviewer</li>
            </ul>
          </div>
        </div>

        <div className="mt-14 pt-6 border-t border-rule flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-ink-faint">
          <p>© 2026 IntelliFlow</p>
          <p className="font-mono text-[11px]">Built for clarity, speed, and verification.</p>
        </div>
      </div>
    </footer>
  );
}
