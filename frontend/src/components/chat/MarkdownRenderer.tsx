"use client";

import React, { useState } from "react";
import { CopyIcon, CheckCircleIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

function isSafeHref(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl, "https://example.com");
    return parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "mailto:";
  } catch {
    return false;
  }
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s)]+)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${keyPrefix}-${idx++}`;

    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={key} className="font-semibold text-ink">
          {renderInline(token.slice(2, -2), `${key}-b`)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(
        <em key={key} className="italic">
          {renderInline(token.slice(1, -1), `${key}-i`)}
        </em>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code
          key={key}
          className="rounded-sm border border-rule bg-surface-elevated px-1.5 py-0.5 font-mono text-[0.85em] text-ink"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch && isSafeHref(linkMatch[2])) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="text-coral hover:text-coral-hover underline underline-offset-4"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    } else if (/^https?:\/\//.test(token) && isSafeHref(token)) {
      nodes.push(
        <a
          key={key}
          href={token}
          target="_blank"
          rel="noopener noreferrer"
          className="text-coral hover:text-coral-hover underline underline-offset-4 break-all"
        >
          {token}
        </a>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function CodeBlock({ code, language }: { code: string; language?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <div className="my-3 rounded-lg border border-rule bg-surface-elevated overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-rule bg-canvas/70 text-[11px] font-mono text-ink-muted">
        <span>{language || "code"}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 hover:text-ink transition-colors cursor-pointer"
        >
          {copied ? (
            <>
              <CheckCircleIcon className="w-3 h-3 text-emerald" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <CopyIcon className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto font-mono text-xs leading-relaxed text-ink">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*$/.test(line);
}

function parseTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

export function MarkdownRenderer({ content, className }: MarkdownRendererProps) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = line.match(/^```([\w-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1];
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1; // skip closing fence
      blocks.push(<CodeBlock key={`code-${i}`} code={codeLines.join("\n")} language={lang} />);
      continue;
    }

    // Headings (# to ####)
    const headingMatch = line.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const text = headingMatch[2].trim();
      const key = `h-${i}`;
      if (level === 1) {
        blocks.push(
          <h1 key={key} className="font-display text-xl sm:text-2xl text-ink mt-5 first:mt-0 mb-2">
            {renderInline(text, key)}
          </h1>
        );
      } else if (level === 2) {
        blocks.push(
          <h2 key={key} className="font-display text-lg sm:text-xl text-ink mt-5 first:mt-0 mb-2 pb-1 border-b border-rule/70">
            {renderInline(text, key)}
          </h2>
        );
      } else if (level === 3) {
        blocks.push(
          <h3 key={key} className="text-sm sm:text-base font-semibold text-ink mt-4 first:mt-0 mb-1.5">
            {renderInline(text, key)}
          </h3>
        );
      } else {
        blocks.push(
          <h4 key={key} className="text-xs sm:text-sm font-semibold uppercase tracking-wide text-ink-muted mt-3 first:mt-0 mb-1">
            {renderInline(text, key)}
          </h4>
        );
      }
      i += 1;
      continue;
    }

    // Table
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headers = parseTableRow(line);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].includes("|") && lines[i].trim() !== "") {
        rows.push(parseTableRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div key={`table-${i}`} className="my-3 overflow-x-auto rounded-lg border border-rule">
          <table className="w-full text-left border-collapse text-xs sm:text-sm">
            <thead className="bg-surface-elevated border-b border-rule">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-3 py-2 font-semibold text-ink">
                    {renderInline(h, `th-${i}-${idx}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {rows.map((row, rIdx) => (
                <tr key={rIdx} className="bg-surface/60">
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-ink-muted align-top">
                      {renderInline(row[cIdx] ?? "", `td-${i}-${rIdx}-${cIdx}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^\s*>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-3 border-l-2 border-coral pl-3.5 py-0.5 text-sm text-ink-muted italic space-y-1"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInline(ql, `bq-${i}-${qIdx}`)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Bullet list
    if (/^\s*[-*•]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2.5 list-disc pl-5 space-y-1.5 text-sm text-ink leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `li-${i}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\s*\d+[.)]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2.5 list-decimal pl-5 space-y-1.5 text-sm text-ink leading-relaxed">
          {items.map((item, idx) => (
            <li key={idx}>{renderInline(item, `oli-${i}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect contiguous non-structural lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^```/.test(lines[i]) &&
      !/^(#{1,4})\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) &&
      !/^\s*[-*•]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !(lines[i].includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p key={`p-${i}`} className="my-2.5 first:mt-0 last:mb-0 text-sm text-ink leading-relaxed">
        {renderInline(paraLines.join(" "), `p-${i}`)}
      </p>
    );
  }

  return <div className={cn("space-y-1", className)}>{blocks}</div>;
}
