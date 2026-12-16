import React from "react";
import { cn } from "@/lib/utils";

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "coral" | "secondary" | "outline" | "ghost" | "danger" | "subtle";
  size?: "sm" | "md" | "lg" | "icon";
  icon?: React.ReactNode;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      children,
      className,
      variant = "secondary",
      size = "md",
      icon,
      disabled,
      ...props
    },
    ref
  ) => {
    const variantStyles = {
      // MD button-primary: tertiary (#E6E6E6 dark / #171717 light) with crisp ink
      primary:
        "bg-tertiary hover:opacity-95 text-tertiary-ink font-medium border border-transparent shadow-editorial active:scale-[0.98]",
      coral:
        "bg-coral hover:bg-coral-hover text-white font-medium border border-coral hover:border-coral-hover active:scale-[0.98]",
      secondary:
        "bg-transparent hover:bg-surface-elevated text-ink-muted hover:text-ink border border-rule-strong active:scale-[0.98]",
      outline:
        "bg-transparent hover:bg-surface-elevated text-ink border border-rule-strong hover:border-ink/40 active:scale-[0.98]",
      ghost:
        "bg-transparent hover:bg-surface-elevated text-ink-muted hover:text-ink border border-transparent",
      subtle:
        "bg-coral-soft hover:bg-coral/20 text-coral border border-coral-border",
      danger:
        "bg-coral-soft hover:bg-coral/20 text-coral border border-coral-border",
    };

    const sizeStyles = {
      sm: "h-8 px-3 text-xs gap-1.5 rounded-sm",
      md: "h-[41px] px-3.5 text-sm font-medium gap-2 rounded-md",
      lg: "h-[44px] px-5 text-sm font-medium gap-2 rounded-md",
      icon: "p-2 shrink-0 rounded-md",
    };

    return (
      <button
        ref={ref}
        disabled={disabled}
        className={cn(
          "group inline-flex items-center justify-center transition-all duration-200 ease-studio disabled:opacity-45 disabled:pointer-events-none cursor-pointer select-none",
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {icon && (
          <span className="shrink-0 transition-transform duration-200 group-hover:translate-x-0.5">
            {icon}
          </span>
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
