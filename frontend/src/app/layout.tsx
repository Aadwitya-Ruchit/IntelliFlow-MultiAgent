import type { Metadata } from "next";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "IntelliFlow — One Workspace. Infinite Possibilities.",
    template: "%s | IntelliFlow",
  },
  description:
    "Research, analyze, write, code and automate with a coordinated team of specialized AI agents in one unified workspace.",
  keywords: [
    "IntelliFlow",
    "AI workspace",
    "AI workflow automation",
    "multi-agent orchestration",
    "Planner Researcher Analyst Writer Reviewer",
  ],
};

const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = window.localStorage.getItem("intelliflow-theme");
    var prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var mode = stored === "dark" || stored === "light" ? stored : (prefersDark ? "dark" : "light");
    if (mode === "dark") document.documentElement.classList.add("dark");
    else document.documentElement.classList.remove("dark");
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-canvas text-ink antialiased font-sans selection:bg-coral/20 selection:text-ink">
        <ThemeProvider>
          <AuthProvider>{children}</AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
