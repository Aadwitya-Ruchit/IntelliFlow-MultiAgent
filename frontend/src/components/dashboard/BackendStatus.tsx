"use client";

import React, { useEffect, useState, useCallback } from "react";
import { fetchHealthStatus } from "@/lib/api";
import { HealthResponse } from "@/types";
import { RefreshCwIcon } from "@/components/ui/Icons";
import { cn } from "@/lib/utils";

interface BackendStatusProps {
  className?: string;
  compact?: boolean;
  tone?: "paper" | "ink";
  density?: "default" | "rail";
}

export function BackendStatus({
  className,
  compact = false,
  density = "default",
}: BackendStatusProps) {
  const [status, setStatus] = useState<"checking" | "online" | "offline">("checking");
  const [healthData, setHealthData] = useState<HealthResponse | null>(null);
  const [latency, setLatency] = useState<number | null>(null);
  const [lastChecked, setLastChecked] = useState<Date | null>(null);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const checkStatus = useCallback(async () => {
    setIsRefreshing(true);
    const result = await fetchHealthStatus(3500);
    setLatency(result.latencyMs);
    setLastChecked(new Date());

    if (result.ok && result.data) {
      setStatus("online");
      setHealthData(result.data);
    } else {
      setStatus("offline");
      setHealthData(null);
    }
    setIsRefreshing(false);
  }, []);

  useEffect(() => {
    checkStatus();
    const interval = setInterval(checkStatus, 30000);
    return () => clearInterval(interval);
  }, [checkStatus]);

  const statusLabel =
    status === "online"
      ? "Engine live"
      : status === "checking"
        ? "Checking"
        : "Engine offline";

  const markClass =
    status === "online"
      ? "bg-emerald"
      : status === "checking"
        ? "bg-cyan if-pulse"
        : "bg-coral";

  if (density === "rail") {
    return (
      <button
        type="button"
        onClick={checkStatus}
        title={`Backend ${statusLabel}${latency !== null ? ` · ${latency}ms` : ""}${lastChecked ? ` · ${lastChecked.toLocaleTimeString()}` : ""}`}
        aria-label={`Backend status: ${statusLabel}`}
        className={cn(
          "flex items-center justify-center w-full py-2 text-ink-muted hover:text-ink cursor-pointer",
          className
        )}
      >
        <span className={cn("w-2.5 h-2.5 rounded-full shrink-0", markClass)} />
      </button>
    );
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={checkStatus}
        title="Click to refresh backend health"
        className={cn(
          "inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-rule bg-surface text-[11px] font-mono text-ink hover:border-rule-strong transition-colors cursor-pointer",
          className
        )}
      >
        <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", markClass)} />
        <span className="font-sans font-medium tracking-tight text-ink">
          {statusLabel}
        </span>
        {status === "online" && latency !== null && (
          <span className="border-l border-rule pl-1.5 text-[10px] text-ink-muted">
            {latency}ms
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      className={cn(
        "rounded-lg border border-rule bg-surface p-3 text-xs text-ink",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className={cn("w-2 h-2 rounded-full shrink-0", markClass)} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-medium truncate text-ink">
                FastAPI Engine
              </span>
              <span className="text-[10px] font-mono text-ink-muted">
                /health
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={checkStatus}
          disabled={isRefreshing}
          aria-label="Refresh backend status"
          title="Refresh backend status"
          className="p-1 rounded-md text-ink-muted hover:text-ink hover:bg-surface-elevated transition-colors duration-150 disabled:opacity-40 cursor-pointer"
        >
          <RefreshCwIcon
            className={cn("w-3.5 h-3.5", isRefreshing && "animate-spin text-coral")}
          />
        </button>
      </div>

      {status === "online" && healthData && (
        <div className="mt-2 pt-2 border-t border-rule flex items-center justify-between text-[11px] font-mono text-ink-muted">
          <span>v{healthData.version}</span>
          <span className="text-ink font-medium">{latency}ms</span>
          <span className="capitalize">{healthData.environment}</span>
        </div>
      )}

      {status === "offline" && (
        <div className="mt-2 pt-2 border-t border-rule text-[10px] font-mono text-coral">
          Backend not responding
        </div>
      )}
    </div>
  );
}
