import React from "react";
import { cn } from "@/lib/utils";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hoverEffect?: boolean;
  elevation?: "base" | "elevated" | "subtle";
  glow?: string;
}

export function Card({
  children,
  className,
  hoverEffect = false,
  elevation = "base",
  glow = "none",
  ...props
}: CardProps) {
  const elevationStyles = {
    base: "bg-surface border-rule",
    elevated: "bg-surface-elevated border-rule-strong",
    subtle: "bg-canvas-subtle border-rule",
  };

  return (
    <div
      className={cn(
        "rounded-lg border text-ink transition-colors duration-200 ease-studio",
        elevationStyles[elevation],
        hoverEffect && "hover:border-rule-strong hover:bg-surface-elevated",
        glow !== "none" && "border-l-2 border-l-coral",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center justify-between px-6 py-4 border-b border-rule",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function CardTitle({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn(
        "text-sm font-medium tracking-tight text-ink",
        className
      )}
      {...props}
    >
      {children}
    </h3>
  );
}

export function CardDescription({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("text-sm text-ink-muted mt-1 leading-normal", className)}
      {...props}
    >
      {children}
    </p>
  );
}

export function CardContent({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn("p-6", className)} {...props}>
      {children}
    </div>
  );
}

export function CardFooter({
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "flex items-center px-6 py-3 border-t border-rule text-xs text-ink-muted",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
