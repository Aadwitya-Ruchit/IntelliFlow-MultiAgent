"""
IntelliFlow Backend — Reproducible Performance Benchmark Runner

Measures execution duration, reliability, agent latencies, and token metadata
for the five-agent workflow engine across representative enterprise prompts.
"""

import argparse
import asyncio
from datetime import datetime, timezone
import math
import os
from pathlib import Path
import platform
import statistics
import subprocess
import time
from typing import Any, Optional

from pydantic import BaseModel, Field

from app.core.config import settings
from app.core.logging import logger
from app.models.workflow import WorkflowStatus
from app.orchestration.engine import WorkflowEngine


DEFAULT_PROMPTS = [
    "Research the top enterprise AI automation platforms and prepare a competitive analysis.",
    "Audit pull request diffs, execute static AST linters, and generate pytest regression suites.",
    "Ingest multi-page corporate balance sheets, extract GAAP tables, and run verification equations.",
    "Evaluate customer support tickets, score urgency, and dispatch CRM alerts to engineers.",
]

FALLBACK_PROVENANCE_NOTE = (
    "This benchmark was executed using the local DeterministicFallbackEngine (mock_fallback). "
    "Token usage is unavailable for local fallback execution; the legacy numeric total is zero and "
    "is marked unknown. This zero does NOT reflect Google Gemini or Groq API tokens, billing units, "
    "or live web research. All outputs are unverified draft artifacts."
)


class AgentTimingMetric(BaseModel):
    """Timing and token metrics for an individual agent stage."""
    latency_ms: int = 0
    tokens_processed: int = 0
    state: str = "unknown"
    provider: Optional[str] = None
    is_fallback: Optional[bool] = None
    token_usage_known: Optional[bool] = None


class RunMetric(BaseModel):
    """Recorded metrics for an individual workflow execution run."""
    run_id: str
    iteration: int
    prompt: str
    status: str  # "completed" | "failed"
    duration_seconds: float
    provider: str
    is_fallback: Optional[bool]
    providers_used: list[str] = Field(default_factory=list)
    fallback_agents: list[str] = Field(default_factory=list)
    token_usage_complete: Optional[bool] = None
    total_tokens: int = 0
    confidence_score: float = 0.0
    active_stage: str = ""
    agent_metrics: dict[str, AgentTimingMetric] = Field(default_factory=dict)
    error: Optional[str] = None
    failed_agent: Optional[str] = None
    error_code: Optional[str] = None
    failure_details: Optional[dict[str, Any]] = None


class LatencySummary(BaseModel):
    """Aggregate latency metrics across benchmark runs."""
    count: int = 0
    mean_seconds: float = 0.0
    median_seconds: float = 0.0
    min_seconds: float = 0.0
    max_seconds: float = 0.0
    p95_seconds: float = 0.0


class TokenSummary(BaseModel):
    """Aggregate token metrics across benchmark runs."""
    total_tokens_sum: int = 0
    mean_tokens: float = 0.0
    median_tokens: float = 0.0
    min_tokens: int = 0
    max_tokens: int = 0
    token_accounting_note: str
    usage_complete: Optional[bool] = None


class BenchmarkSummary(BaseModel):
    """High-level summary of benchmark execution performance and reliability."""
    total_runs: int
    successful_runs: int
    failed_runs: int
    success_rate_percent: float
    latency: LatencySummary
    tokens: TokenSummary


class SystemMetadata(BaseModel):
    """Execution environment details."""
    python_version: str
    platform: str
    git_revision: Optional[str] = None
    timestamp_utc: str


class BenchmarkReport(BaseModel):
    """Machine-readable benchmark output container."""
    benchmark_version: str = "0.1.0"
    metadata: SystemMetadata
    config: dict[str, Any]
    summary: BenchmarkSummary
    runs: list[RunMetric]
    provenance_disclaimer: str


def calculate_percentile(sorted_values: list[float], percentile: float) -> float:
    """Calculate the p-th percentile of a sorted list using linear interpolation."""
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return sorted_values[0]

    k = (len(sorted_values) - 1) * (percentile / 100.0)
    f = math.floor(k)
    c = math.ceil(k)

    if f == c:
        return sorted_values[int(k)]

    weight = k - f
    return sorted_values[f] * (1.0 - weight) + sorted_values[c] * weight


def calculate_summary_statistics(
    runs: list[RunMetric],
    token_accounting_note: str = FALLBACK_PROVENANCE_NOTE,
) -> BenchmarkSummary:
    """Compute aggregate statistical metrics across recorded benchmark runs."""
    total_runs = len(runs)
    if total_runs == 0:
        return BenchmarkSummary(
            total_runs=0,
            successful_runs=0,
            failed_runs=0,
            success_rate_percent=0.0,
            latency=LatencySummary(),
            tokens=TokenSummary(token_accounting_note=token_accounting_note),
        )

    successful_runs = sum(1 for r in runs if r.status == WorkflowStatus.COMPLETED.value)
    failed_runs = total_runs - successful_runs
    success_rate_percent = round((successful_runs / total_runs) * 100.0, 2)

    # Durations include all completed execution runs
    durations = sorted(r.duration_seconds for r in runs if r.duration_seconds > 0)
    if durations:
        latency = LatencySummary(
            count=len(durations),
            mean_seconds=round(statistics.mean(durations), 4),
            median_seconds=round(statistics.median(durations), 4),
            min_seconds=round(min(durations), 4),
            max_seconds=round(max(durations), 4),
            p95_seconds=round(calculate_percentile(durations, 95.0), 4),
        )
    else:
        latency = LatencySummary()

    # Token counts
    token_counts = [r.total_tokens for r in runs if r.total_tokens > 0]
    if token_counts:
        tokens = TokenSummary(
            total_tokens_sum=sum(token_counts),
            mean_tokens=round(statistics.mean(token_counts), 2),
            median_tokens=round(statistics.median(token_counts), 2),
            min_tokens=min(token_counts),
            max_tokens=max(token_counts),
            token_accounting_note=token_accounting_note,
            usage_complete=(
                True if all(r.token_usage_complete is True for r in runs)
                else False if any(r.token_usage_complete is False for r in runs)
                else None
            ),
        )
    else:
        tokens = TokenSummary(
            token_accounting_note=token_accounting_note,
            usage_complete=(
                True if runs and all(r.token_usage_complete is True for r in runs)
                else False if any(r.token_usage_complete is False for r in runs)
                else None
            ),
        )

    return BenchmarkSummary(
        total_runs=total_runs,
        successful_runs=successful_runs,
        failed_runs=failed_runs,
        success_rate_percent=success_rate_percent,
        latency=latency,
        tokens=tokens,
    )


def get_git_revision() -> Optional[str]:
    """Retrieve the current Git commit hash if in a Git repository."""
    try:
        proc = subprocess.run(
            ["git", "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            return proc.stdout.strip()
    except Exception:
        pass
    return None


def sanitize_config(raw_config: dict[str, Any]) -> dict[str, Any]:
    """Ensure no secrets, keys, or sensitive environment variables leak into benchmark reports."""
    sensitive_substrings = ("key", "secret", "token", "password", "auth", "credential")
    sanitized: dict[str, Any] = {}
    for k, v in raw_config.items():
        if any(sub in k.lower() for sub in sensitive_substrings):
            continue
        sanitized[k] = v
    return sanitized


async def run_workflow_benchmark(
    prompts: Optional[list[str]] = None,
    iterations_per_prompt: int = 2,
    provider: str = "mock_fallback",
    persist: bool = False,
    allow_live_api: bool = False,
    output_path: Optional[str] = None,
) -> BenchmarkReport:
    """
    Execute the workflow engine across prompts and iterations, capturing timing,
    token counts, and reliability statistics.
    """
    target_prompts = prompts or DEFAULT_PROMPTS
    active_provider = provider.lower()

    supported_providers = {"mock_fallback", "gemini", "groq"}
    if active_provider not in supported_providers:
        raise ValueError(
            f"Unsupported benchmark provider '{active_provider}'. Choose mock_fallback, gemini, or groq."
        )
    if active_provider in {"gemini", "groq"} and not allow_live_api:
        raise ValueError(
            f"Live {active_provider.title()} benchmarking requires explicit opt-in via allow_live_api=True. "
            "By default, benchmarks must run offline with mock_fallback."
        )
    logger.info(
        "Starting benchmark: %d prompts, %d iterations each (total %d runs) using provider '%s'",
        len(target_prompts),
        iterations_per_prompt,
        len(target_prompts) * iterations_per_prompt,
        active_provider,
    )

    runs: list[RunMetric] = []
    engine = WorkflowEngine(provider=active_provider)

    run_index = 0
    for prompt_idx, prompt in enumerate(target_prompts, start=1):
        for iter_idx in range(1, iterations_per_prompt + 1):
            run_index += 1
            run_id = f"bench-p{prompt_idx}-i{iter_idx}-{run_index}"

            t_start = time.perf_counter()
            try:
                response = await engine.run(
                    goal_prompt=prompt,
                    workflow_id=run_id,
                    persist=persist,
                )
                duration = time.perf_counter() - t_start

                # Collect per-agent metrics
                event_metadata = {}
                for event in response.activity_events or []:
                    if event.meta and "is_fallback" in event.meta:
                        event_metadata[event.agent_role.value] = event.meta

                agent_metrics: dict[str, AgentTimingMetric] = {}
                if response.agents:
                    for role, member in response.agents.items():
                        meta = event_metadata.get(role, {})
                        fallback_value = meta.get("is_fallback")
                        agent_metrics[role] = AgentTimingMetric(
                            latency_ms=member.latency_ms,
                            tokens_processed=member.tokens_processed,
                            state=member.state.value if hasattr(member.state, "value") else str(member.state),
                            provider=meta.get("provider"),
                            is_fallback=bool(fallback_value) if fallback_value is not None else None,
                            token_usage_known=(
                                bool(meta["token_usage_known"])
                                if meta.get("token_usage_known") in (0, 1, False, True)
                                else None
                            ),
                        )

                providers_used = sorted({
                    metric.provider for metric in agent_metrics.values()
                    if metric.provider and metric.provider != "unknown"
                })
                actual_fallback_agents = sorted(
                    role for role, metric in agent_metrics.items() if metric.is_fallback is True
                )
                fallback_values = [m.is_fallback for m in agent_metrics.values()]
                token_known_values = [m.token_usage_known for m in agent_metrics.values()]
                actual_provider = (
                    providers_used[0] if len(providers_used) == 1
                    else "mixed" if providers_used
                    else "unknown"
                )
                actual_fallback = (
                    True if any(value is True for value in fallback_values)
                    else False if fallback_values and all(value is False for value in fallback_values)
                    else None
                )
                tokens_complete = (
                    True if token_known_values and all(value is True for value in token_known_values)
                    else False if any(value is not None for value in token_known_values)
                    else None
                )

                failed_agent = next((
                    role for role, member in (response.agents or {}).items()
                    if (
                        member.state.value if hasattr(member.state, "value") else str(member.state)
                    ) == "failed"
                ), None)
                failed_event = next((
                    event for event in (response.activity_events or [])
                    if failed_agent is not None
                    and event.agent_role.value == failed_agent
                    and getattr(event, "diagnostics", None)
                ), None)
                diagnostics = getattr(failed_event, "diagnostics", None) or {}
                error_code = diagnostics.get("error_code") if isinstance(diagnostics, dict) else None
                failure_details = None
                if isinstance(diagnostics, dict):
                    failure_details = {
                        key: diagnostics[key]
                        for key in ("validation_details", "invalid_sections")
                        if key in diagnostics
                    } or None

                metric = RunMetric(
                    run_id=run_id,
                    iteration=iter_idx,
                    prompt=prompt,
                    status=response.status.value if hasattr(response.status, "value") else str(response.status),
                    duration_seconds=round(duration, 4),
                    provider=actual_provider,
                    is_fallback=actual_fallback,
                    providers_used=providers_used,
                    fallback_agents=actual_fallback_agents,
                    token_usage_complete=tokens_complete,
                    total_tokens=response.total_tokens,
                    confidence_score=response.confidence_score,
                    active_stage=response.active_stage,
                    agent_metrics=agent_metrics,
                    error=None,
                    failed_agent=failed_agent,
                    error_code=error_code,
                    failure_details=failure_details,
                )
            except Exception as err:
                duration = time.perf_counter() - t_start
                safe_error = str(err)
                for api_key in (settings.groq_api_key, settings.gemini_api_key):
                    if api_key:
                        safe_error = safe_error.replace(api_key, "[REDACTED_API_KEY]")
                logger.error("Benchmark run %s raised unexpected exception: %s", run_id, safe_error)
                metric = RunMetric(
                    run_id=run_id,
                    iteration=iter_idx,
                    prompt=prompt,
                    status=WorkflowStatus.FAILED.value,
                    duration_seconds=round(duration, 4),
                    provider="unknown",
                    is_fallback=None,
                    token_usage_complete=None,
                    total_tokens=0,
                    confidence_score=0.0,
                    active_stage="Exception Caught",
                    agent_metrics={},
                    error=f"{type(err).__name__}: {safe_error}",
                )

            runs.append(metric)

    actual_providers = {provider for run in runs for provider in run.providers_used}
    any_fallback = any(run.is_fallback is True for run in runs)
    fallback_unknown = any(run.is_fallback is None for run in runs)
    if "groq" in actual_providers:
        token_note = "Groq usage.total_tokens is recorded when returned; fallback stages have unknown token usage."
    elif "gemini" in actual_providers:
        token_note = "Gemini usageMetadata.totalTokenCount is recorded when returned; fallback stages have unknown token usage."
    elif actual_providers == {"mock_fallback"} or active_provider == "mock_fallback":
        token_note = FALLBACK_PROVENANCE_NOTE
    else:
        token_note = "No provider token usage was confirmed; missing metadata is marked unknown."

    summary = calculate_summary_statistics(runs=runs, token_accounting_note=token_note)

    metadata = SystemMetadata(
        python_version=platform.python_version(),
        platform=platform.platform(),
        git_revision=get_git_revision(),
        timestamp_utc=datetime.now(timezone.utc).isoformat(),
    )

    raw_config = {
        "provider": active_provider,
        "is_fallback": any_fallback if any_fallback or not fallback_unknown else None,
        "iterations_per_prompt": iterations_per_prompt,
        "prompts_count": len(target_prompts),
        "total_runs": len(runs),
        "persist_to_db": persist,
        "timeout_seconds": settings.execution_timeout_seconds,
    }

    report = BenchmarkReport(
        benchmark_version="0.1.0",
        metadata=metadata,
        config=sanitize_config(raw_config),
        summary=summary,
        runs=runs,
        provenance_disclaimer=(
            "Some workflow stages used the deterministic fallback; live API execution is recorded per agent."
            if any_fallback and actual_providers - {"mock_fallback"}
            else FALLBACK_PROVENANCE_NOTE if any_fallback
            else "Live API execution is confirmed per agent in the run metadata."
            if actual_providers - {"mock_fallback"}
            else "Provider execution metadata was unavailable; live API use is not confirmed."
        ),
    )

    if output_path:
        out_file = Path(output_path)
        out_file.parent.mkdir(parents=True, exist_ok=True)
        with open(out_file, "w", encoding="utf-8") as f:
            f.write(report.model_dump_json(indent=2))
        logger.info("Saved benchmark report to %s", out_file.resolve())

    return report


def main() -> None:
    """CLI entrypoint for executing workflow benchmarks."""
    parser = argparse.ArgumentParser(
        description="IntelliFlow Workflow Engine Reproducible Benchmark Runner",
        formatter_class=argparse.ArgumentDefaultsHelpFormatter,
    )
    parser.add_argument(
        "--iterations", "-n",
        type=int,
        default=2,
        help="Number of iterations per prompt (e.g. 2 iterations across 4 prompts = 8 runs)",
    )
    parser.add_argument(
        "--output", "-o",
        type=str,
        default=None,
        help="Path to write JSON benchmark report",
    )
    parser.add_argument(
        "--persist",
        action="store_true",
        default=False,
        help="Persist benchmark runs into SQLite database",
    )
    parser.add_argument(
        "--provider",
        type=str,
        default="mock_fallback",
        choices=["mock_fallback", "gemini", "groq"],
        help="AI provider mode",
    )
    parser.add_argument(
        "--live-api",
        action="store_true",
        default=False,
        help="Explicitly permit live API calls if provider is 'gemini' or 'groq'",
    )

    args = parser.parse_args()

    report = asyncio.run(
        run_workflow_benchmark(
            iterations_per_prompt=args.iterations,
            provider=args.provider,
            persist=args.persist,
            allow_live_api=args.live_api,
            output_path=args.output,
        )
    )

    s = report.summary
    print("\n" + "=" * 60)
    print("  INTELLIFLOW WORKFLOW ENGINE BENCHMARK RESULTS")
    print("=" * 60)
    print(f"Provider:        {report.config.get('provider')} (Fallback: {report.config.get('is_fallback')})")
    print(f"Total Runs:      {s.total_runs}")
    print(f"Success Rate:    {s.success_rate_percent}% ({s.successful_runs} passed, {s.failed_runs} failed)")
    print("-" * 60)
    print("Latency Metrics (Wall-Clock Seconds):")
    print(f"  Mean:          {s.latency.mean_seconds:.4f}s")
    print(f"  Median:        {s.latency.median_seconds:.4f}s")
    print(f"  Min:           {s.latency.min_seconds:.4f}s")
    print(f"  Max:           {s.latency.max_seconds:.4f}s")
    print(f"  P95:           {s.latency.p95_seconds:.4f}s")
    print("-" * 60)
    print("Token Metrics:")
    print(f"  Mean Tokens:   {s.tokens.mean_tokens:.1f}")
    print(f"  Median Tokens: {s.tokens.median_tokens:.1f}")
    print(f"  Total Sum:     {s.tokens.total_tokens_sum}")
    print("=" * 60)
    print(f"Note: {report.provenance_disclaimer[:90]}...")
    if args.output:
        print(f"JSON Report:     {os.path.abspath(args.output)}")
    print("=" * 60 + "\n")


if __name__ == "__main__":
    main()
