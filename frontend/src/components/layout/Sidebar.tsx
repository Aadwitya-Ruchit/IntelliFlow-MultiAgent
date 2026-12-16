"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  DashboardIcon,
  WorkflowsIcon,
  AgentsIcon,
  ActivityIcon,
  SettingsIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
} from "@/components/ui/Icons";
import { BackendStatus } from "@/components/dashboard/BackendStatus";
import { NavItem, ViewTab } from "@/types";
import { cn } from "@/lib/utils";

interface SidebarProps {
  className?: string;
  activeId: ViewTab;
  onNavigate: (id: ViewTab) => void;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: "dashboard",
    label: "Chat",
    href: "#chat",
    icon: "dashboard",
  },
  {
    id: "workflows",
    label: "Workflows",
    href: "#workflows",
    icon: "workflows",
  },
  {
    id: "agents",
    label: "Agents Fleet",
    href: "#agents",
    icon: "agents",
    count: 5,
  },
  {
    id: "activity",
    label: "Activity Log",
    href: "#activity",
    icon: "activity",
  },
  {
    id: "settings",
    label: "Settings",
    href: "#settings",
    icon: "settings",
  },
];

function BrandMark({ collapsed }: { collapsed: boolean }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center shrink-0 rounded-lg bg-coral text-white font-semibold leading-none shadow-sm",
        collapsed ? "w-8 h-8 text-xs" : "w-9 h-9 text-sm"
      )}
      aria-hidden="true"
    >
      IF
    </div>
  );
}

export function Sidebar({
  className,
  activeId,
  onNavigate,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  const getNavIcon = (iconName: string, isActive: boolean) => {
    const iconClass = cn(
      "w-4 h-4 shrink-0 transition-colors duration-150",
      isActive ? "text-coral" : "text-ink-muted group-hover:text-ink"
    );

    switch (iconName) {
      case "dashboard":
        return <DashboardIcon className={iconClass} />;
      case "workflows":
        return <WorkflowsIcon className={iconClass} />;
      case "agents":
        return <AgentsIcon className={iconClass} />;
      case "activity":
        return <ActivityIcon className={iconClass} />;
      case "settings":
        return <SettingsIcon className={iconClass} />;
      default:
        return <DashboardIcon className={iconClass} />;
    }
  };

  return (
    <aside
      className={cn(
        "shrink-0 flex flex-col justify-between bg-canvas-subtle text-ink border-r border-rule select-none transition-[width] duration-200 ease-studio",
        collapsed ? "w-[74px]" : "w-[248px]",
        className
      )}
    >
      <div>
        <div
          className={cn(
            "flex items-start gap-3 border-b border-rule",
            collapsed ? "flex-col items-center px-2 py-4" : "px-4 py-4"
          )}
        >
          <Link href="/" className="flex items-center gap-2.5 min-w-0 flex-1">
            <BrandMark collapsed={collapsed} />
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-base leading-none tracking-tight text-ink">
                  IntelliFlow
                </p>
                <p className="mt-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
                  Workspace
                </p>
              </div>
            )}
          </Link>

          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            className={cn(
              "p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface transition-colors duration-150 cursor-pointer",
              collapsed ? "mt-1" : "ml-auto -mr-1"
            )}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpenIcon className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftCloseIcon className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        <div className={cn(collapsed ? "px-2 py-3" : "px-3 py-4")}>
          {!collapsed && (
            <p className="px-2 pb-2.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">
              Workspace
            </p>
          )}

          <nav aria-label="Dashboard sections" className="flex flex-col space-y-1">
            {NAV_ITEMS.map((item, index) => {
              const isActive = activeId === item.id;
              const ordinal = String(index + 1).padStart(2, "0");
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  title={collapsed ? item.label : undefined}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "group relative w-full flex items-center text-left rounded-md transition-colors duration-150 cursor-pointer",
                    collapsed ? "justify-center py-2.5" : "gap-2.5 px-2.5 py-2",
                    isActive
                      ? "bg-surface text-ink border border-rule shadow-sm"
                      : "text-ink-muted hover:text-ink hover:bg-surface/60 border border-transparent"
                  )}
                >
                  {isActive && !collapsed && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-coral" />
                  )}

                  {!collapsed && (
                    <span className="w-4 font-mono text-[10px] text-ink-faint">
                      {ordinal}
                    </span>
                  )}

                  {getNavIcon(item.icon, isActive)}

                  {!collapsed && (
                    <div className="flex items-baseline justify-between w-full min-w-0 gap-2">
                      <span className="truncate text-[13px] font-medium tracking-tight">
                        {item.label}
                      </span>
                      {item.count !== undefined && (
                        <span className="font-mono text-[10px] text-ink-faint">
                          {item.count}
                        </span>
                      )}
                    </div>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className={cn("border-t border-rule", collapsed ? "px-2 py-2.5" : "p-3")}>
        {!collapsed && (
          <p className="px-1 pb-2 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-faint">
            Engine Uplink
          </p>
        )}
        {collapsed ? (
          <BackendStatus density="rail" tone="ink" />
        ) : (
          <BackendStatus tone="paper" />
        )}
      </div>
    </aside>
  );
}
