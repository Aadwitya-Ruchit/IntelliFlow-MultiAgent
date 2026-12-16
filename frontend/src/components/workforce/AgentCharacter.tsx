"use client";

import React from "react";
import { AgentRole, AgentState } from "@/types/workforce";
import { cn } from "@/lib/utils";

interface AgentCharacterProps {
  role: AgentRole;
  state: AgentState;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  showNameplate?: boolean;
}

const ROLE_THEMES: Record<AgentRole, { primary: string; secondary: string }> = {
  planner: { primary: "#38BDF8", secondary: "#0284C7" },
  researcher: { primary: "#FF6363", secondary: "#F04F55" },
  analyst: { primary: "#34D399", secondary: "#059669" },
  writer: { primary: "#FBBF24", secondary: "#D97706" },
  reviewer: { primary: "#71717A", secondary: "#52525B" },
};

export function AgentCharacter({
  role,
  state,
  size = "md",
  className,
  showNameplate = false,
}: AgentCharacterProps) {
  const isThinking = state === "thinking" || state === "planning";
  const isWorking = state === "working";
  const isCompleted = state === "completed";
  const isWaiting = state === "waiting" || state === "idle";
  const isFailed = state === "failed";

  const sizeClasses = {
    sm: "w-10 h-10",
    md: "w-12 h-12",
    lg: "w-16 h-16",
    xl: "w-20 h-20",
  };

  const theme = ROLE_THEMES[role];

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center select-none shrink-0 transition-all duration-300",
        sizeClasses[size],
        isWaiting && "opacity-55",
        isFailed && "opacity-90",
        className
      )}
    >
      <svg
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-full"
        aria-hidden="true"
      >
        {(isWorking || isThinking) && (
          <circle
            cx="32"
            cy="32"
            r="28"
            stroke={theme.primary}
            strokeWidth="1.5"
            strokeDasharray="5 4"
            className="animate-[spin_7s_linear_infinite] motion-reduce:animate-none opacity-80"
          />
        )}

        {isCompleted && (
          <circle
            cx="32"
            cy="32"
            r="28"
            stroke="#34D399"
            strokeWidth="1.5"
            opacity="0.85"
          />
        )}

        <polygon
          points="32,7 52,18 52,46 32,57 12,46 12,18"
          fill={theme.primary}
          fillOpacity="0.14"
          stroke={theme.primary}
          strokeWidth="1.75"
        />

        {role === "planner" && (
          <g>
            <rect x="22" y="21" width="20" height="6" rx="1.5" stroke={theme.primary} strokeWidth="1.6" />
            <path d="M32 27v5M24 32h16M24 32v6M40 32v6" stroke={theme.primary} strokeWidth="1.6" strokeLinecap="round" />
            <circle cx="24" cy="40" r="2.5" fill={theme.primary} />
            <circle cx="40" cy="40" r="2.5" fill={theme.primary} />
          </g>
        )}

        {role === "researcher" && (
          <g>
            <circle cx="30" cy="30" r="8.5" stroke={theme.primary} strokeWidth="1.75" />
            <line x1="36.5" y1="36.5" x2="43" y2="43" stroke={theme.primary} strokeWidth="2" strokeLinecap="round" />
            <circle cx="30" cy="30" r="3" fill={theme.primary} />
          </g>
        )}

        {role === "analyst" && (
          <g>
            <line x1="21" y1="41" x2="21" y2="33" stroke={theme.primary} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="28" y1="41" x2="28" y2="24" stroke={theme.primary} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="35" y1="41" x2="35" y2="29" stroke={theme.primary} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="42" y1="41" x2="42" y2="21" stroke={theme.primary} strokeWidth="2.5" strokeLinecap="round" />
          </g>
        )}

        {role === "writer" && (
          <g>
            <line x1="21" y1="24" x2="43" y2="24" stroke={theme.primary} strokeWidth="1.8" strokeLinecap="round" />
            <line x1="21" y1="31" x2="43" y2="31" stroke={theme.primary} strokeWidth="1.8" strokeLinecap="round" />
            <line x1="21" y1="38" x2="35" y2="38" stroke={theme.primary} strokeWidth="1.8" strokeLinecap="round" />
          </g>
        )}

        {role === "reviewer" && (
          <g>
            <path
              d="M32 19L42 23.5V31.5C42 38 37.7 43.3 32 45C26.3 43.3 22 38 22 31.5V23.5L32 19Z"
              stroke={theme.primary}
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
            <polyline
              points="27.5,32 30.5,35 36.5,28.5"
              stroke={theme.primary}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {isCompleted && (
          <g transform="translate(42, 6)">
            <circle cx="6" cy="6" r="6" fill="#34D399" />
            <polyline
              points="3.5,6 5.5,8 8.5,4"
              stroke="#FFFFFF"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        )}

        {(isWorking || isThinking) && (
          <g transform="translate(42, 6)">
            <circle cx="6" cy="6" r="5" fill={theme.primary} />
          </g>
        )}

        {isFailed && (
          <g transform="translate(42, 6)">
            <circle cx="6" cy="6" r="6" fill="#FF6363" />
            <line x1="6" y1="3.5" x2="6" y2="6.5" stroke="#FFFFFF" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="6" cy="8.5" r="0.8" fill="#FFFFFF" />
          </g>
        )}
      </svg>

      {showNameplate && (
        <span className="text-[10px] font-mono text-ink-muted capitalize mt-1 tracking-tight">
          {role}
        </span>
      )}
    </div>
  );
}
