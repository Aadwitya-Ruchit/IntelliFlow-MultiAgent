import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Core surfaces from design MD (#07080A / #101114 dark, #FFFFFF / #F7F7F8 light)
        canvas: {
          DEFAULT: "var(--canvas)",
          subtle: "var(--canvas-subtle)",
        },
        surface: {
          DEFAULT: "var(--surface)",
          elevated: "var(--surface-elevated)",
          hover: "var(--surface-hover)",
        },
        ink: {
          DEFAULT: "var(--ink)",
          muted: "var(--ink-muted)",
          faint: "var(--ink-faint)",
        },
        rule: {
          DEFAULT: "var(--rule)",
          strong: "var(--rule-strong)",
        },
        // Primary Brand Accent — Coral Red (#FF6363 / #D9142D)
        coral: {
          DEFAULT: "#FF6363",
          hover: "#D9142D",
          soft: "var(--coral-soft)",
          border: "var(--coral-border)",
          muted: "#FF8A8A",
        },
        tertiary: {
          DEFAULT: "var(--tertiary)",
          ink: "var(--tertiary-ink)",
        },
        // Restrained Supporting Accents
        cyan: {
          DEFAULT: "#38BDF8",
          soft: "rgba(56, 189, 248, 0.12)",
        },
        emerald: {
          DEFAULT: "#34D399",
          soft: "rgba(52, 211, 153, 0.12)",
        },
        amber: {
          DEFAULT: "#FBBF24",
          soft: "rgba(251, 191, 36, 0.12)",
        },
        // Semantic aliases
        signal: {
          DEFAULT: "#FF6363",
          hover: "#D9142D",
          subtle: "var(--coral-soft)",
        },
        accent: {
          DEFAULT: "#FF6363",
          hover: "#D9142D",
          subtle: "var(--coral-soft)",
          border: "var(--coral-border)",
        },
        panel: {
          DEFAULT: "var(--surface)",
          elevated: "var(--surface-elevated)",
          hover: "var(--surface-hover)",
          border: "var(--rule)",
          "border-subtle": "var(--rule)",
        },
        role: {
          planner: "#38BDF8",
          researcher: "#FF6363",
          analyst: "#34D399",
          writer: "#FBBF24",
          reviewer: "var(--role-reviewer)",
        },
      },
      fontFamily: {
        sans: [
          "var(--font-sans)",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        display: [
          "var(--font-sans)",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Helvetica Neue",
          "Arial",
          "sans-serif",
        ],
        mono: [
          "var(--font-mono)",
          "Geist Mono",
          "JetBrains Mono",
          "SFMono-Regular",
          "Consolas",
          "ui-monospace",
          "monospace",
        ],
      },
      borderRadius: {
        none: "0px",
        sm: "6px",
        DEFAULT: "8px",
        md: "8px",
        lg: "12px",
        xl: "18px",
        "2xl": "18px",
        full: "9999px",
      },
      boxShadow: {
        none: "none",
        editorial: "var(--shadow-sm)",
        "editorial-lg": "var(--shadow-lg)",
        coral: "0 0 32px -8px rgba(255, 99, 99, 0.35)",
      },
      transitionTimingFunction: {
        studio: "cubic-bezier(0.22, 1, 0.36, 1)",
      },
    },
  },
  plugins: [],
};

export default config;
