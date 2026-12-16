"use client";

import React, { useState } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

interface PasswordInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  id: string;
  label: string;
  hint?: string;
}

export function PasswordInput({
  id,
  label,
  hint,
  className,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="block text-xs font-medium text-ink">
          {label}
        </label>
        {hint && <span className="text-[11px] text-ink-muted">{hint}</span>}
      </div>

      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className={cn(
            "w-full rounded-lg border border-rule-strong bg-canvas px-3.5 py-2.5 pr-10 text-sm text-ink placeholder:text-ink-faint focus:border-coral focus:outline-none transition-colors",
            className
          )}
          {...props}
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={visible}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors cursor-pointer"
        >
          {visible ? (
            <EyeOffIcon className="w-4 h-4" />
          ) : (
            <EyeIcon className="w-4 h-4" />
          )}
        </button>
      </div>
    </div>
  );
}
