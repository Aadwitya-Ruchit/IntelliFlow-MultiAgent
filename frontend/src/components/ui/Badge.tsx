import React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "success" | "warning" | "error" | "info" | "neutral" | "accent" | "purple";
  size?: "sm" | "md";
  dot?: boolean;
}

export function Badge({
  children,
  variant = "neutral",
  size = "md",
  dot = false,
  className,
  ...props
}: BadgeProps) {
  const variantStyles = {
    success: "bg-emerald-soft text-[#0F766E] dark:text-[#34D399] border-emerald/25",
    warning: "bg-amber-soft text-[#92400E] dark:text-[#FBBF24] border-amber/25",
    error: "bg-coral-soft text-[#D9142D] dark:text-[#FF6363] border-coral-border",
    info: "bg-cyan-soft text-[#0369A1] dark:text-[#38BDF8] border-cyan/25",
    accent: "bg-coral-soft text-[#D9142D] dark:text-[#FF6363] border-coral-border",
    purple: "bg-surface text-ink-muted border-rule-strong",
    neutral: "bg-surface text-ink-muted border-rule",
  };

  const dotColors = {
    success: "bg-emerald",
    warning: "bg-amber",
    error: "bg-coral",
    info: "bg-cyan",
    accent: "bg-coral",
    purple: "bg-ink-muted",
    neutral: "bg-ink-faint",
  };

  const sizeStyles = {
    sm: "px-2 py-0.5 text-[10px] font-medium tracking-[0.04em]",
    md: "px-2.5 py-0.5 text-[11px] font-medium tracking-[0.03em]",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-mono",
        variantStyles[variant],
        sizeStyles[size],
        className
      )}
      {...props}
    >
      {dot && (
        <span
          className={cn("w-1.5 h-1.5 shrink-0 rounded-full", dotColors[variant])}
        />
      )}
      {children}
    </span>
  );
}
