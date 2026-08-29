"""OpenTelemetry-compatible metrics, traces, and structured logs. Master doc §21."""

from __future__ import annotations

import logging
import threading
import time
from collections import defaultdict
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from prometheus_client import (
    CONTENT_TYPE_LATEST,
    CollectorRegistry,
    Counter,
    Gauge,
    Histogram,
    generate_latest,
)

_lock = threading.Lock()
_counts: dict[str, float] = defaultdict(float)
_log_rows: list[dict[str, Any]] = []

_otel_ready = False
_tracer: Any = None
_meter: Any = None

registry = CollectorRegistry()

stage_latency = Histogram(
    "aase_stage_latency_seconds",
    "Pipeline stage latency",
    ["stage"],
    registry=registry,
)
queue_wait = Histogram(
    "aase_queue_wait_seconds",
    "Time waiting for a run lease",
    registry=registry,
)
active_agents = Gauge(
    "aase_active_agents",
    "Active agents on a run",
    ["run_id"],
    registry=registry,
)
branch_runtime = Histogram(
    "aase_branch_runtime_seconds",
    "Scenario branch runtime",
    ["branch"],
    registry=registry,
)
model_calls = Counter(
    "aase_model_calls_total",
    "LiteLLM completions",
    ["tier", "model", "fallback"],
    registry=registry,
)
model_tokens = Counter(
    "aase_model_tokens_total",
    "Prompt and completion tokens",
    ["direction", "tier"],
    registry=registry,
)
model_cost = Counter(
    "aase_model_cost_usd_total",
    "Estimated model spend",
    ["tier"],
    registry=registry,
)
evidence_chunks = Counter(
    "aase_evidence_chunks_total",
    "Evidence chunks by trust status",
    ["trust_status"],
    registry=registry,
)
retrieval_hits = Counter(
    "aase_retrieval_hits_total",
    "Trusted retrieval hits",
    registry=registry,
)
evidence_freshness = Histogram(
    "aase_evidence_freshness_days",
    "Observed age of evidence",
    registry=registry,
)
quality_gauge = Gauge(
    "aase_quality_ratio",
    "Quality ratios for a completed run",
    ["metric"],
    registry=registry,
)
reliability_events = Counter(
    "aase_reliability_events_total",
    "Timeouts, fallbacks, degradation",
    ["kind"],
    registry=registry,
)
cache_events = Counter(
    "aase_cache_events_total",
    "Semantic cache hits and stale bypasses",
    ["kind"],
    registry=registry,
)


def _inc(name: str, amount: float = 1.0) -> None:
    with _lock:
        _counts[name] += amount


def snapshot() -> dict[str, float]:
    with _lock:
        return dict(_counts)


def reset() -> None:
    with _lock:
        _counts.clear()
        _log_rows.clear()


def forget_run(run_id: str) -> None:
    with _lock:
        _log_rows[:] = [row for row in _log_rows if row.get("run_id") != run_id]


def user_content_logs() -> list[dict[str, Any]]:
    with _lock:
        return list(_log_rows)


def record_log(*, run_id: str | None, message: str, extra: dict[str, Any] | None = None) -> None:
    from app.services.trust_gate.patterns import redact_secrets

    safe = redact_secrets(message)
    row = {"run_id": run_id, "message": safe, **(extra or {})}
    with _lock:
        _log_rows.append(row)
    logging.getLogger("aase").info(safe)


def setup_otel() -> None:
    """Best-effort OTel SDK. Tests and CI keep working if exporters are unused."""
    global _otel_ready, _tracer, _meter
    if _otel_ready:
        return
    try:
        from opentelemetry import metrics, trace
        from opentelemetry.sdk.metrics import MeterProvider
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import SimpleSpanProcessor
        from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

        resource = Resource.create({"service.name": "aase-backend"})
        provider = TracerProvider(resource=resource)
        provider.add_span_processor(SimpleSpanProcessor(InMemorySpanExporter()))
        trace.set_tracer_provider(provider)
        metrics.set_meter_provider(MeterProvider(resource=resource))
        _tracer = trace.get_tracer("aase")
        _meter = metrics.get_meter("aase")
        _otel_ready = True
    except Exception:
        _otel_ready = False


@contextmanager
def span(name: str, **attrs: Any) -> Iterator[None]:
    setup_otel()
    started = time.perf_counter()
    ctx: Any = None
    if _tracer is not None:
        ctx = _tracer.start_as_current_span(name)
        ctx.__enter__()
        span_obj = trace_span()
        if span_obj is not None:
            for key, value in attrs.items():
                span_obj.set_attribute(key, str(value))
    try:
        yield
    finally:
        _inc(f"trace.{name}")
        _inc("performance.stage_latency_ms", (time.perf_counter() - started) * 1000)
        if ctx is not None:
            ctx.__exit__(None, None, None)


def trace_span() -> Any:
    try:
        from opentelemetry import trace

        return trace.get_current_span()
    except Exception:
        return None


def record_stage(stage: str, seconds: float) -> None:
    stage_latency.labels(stage=stage).observe(seconds)
    _inc(f"performance.stage.{stage}", seconds)


def record_queue_wait(seconds: float) -> None:
    queue_wait.observe(seconds)
    _inc("performance.queue_wait", seconds)


def record_active_agents(run_id: str, count: int) -> None:
    active_agents.labels(run_id=run_id).set(count)
    _inc("performance.active_agents", float(count))


def record_branch_runtime(branch: str, seconds: float) -> None:
    branch_runtime.labels(branch=branch).observe(seconds)
    _inc("performance.branch_runtime", seconds)


def record_model_usage(
    *,
    tier: str,
    model: str,
    prompt_tokens: int,
    completion_tokens: int,
    cost_usd: float,
    fallback: bool = False,
) -> None:
    model_calls.labels(tier=tier, model=model, fallback=str(fallback).lower()).inc()
    model_tokens.labels(direction="input", tier=tier).inc(prompt_tokens)
    model_tokens.labels(direction="output", tier=tier).inc(completion_tokens)
    model_cost.labels(tier=tier).inc(cost_usd)
    _inc("model.calls")
    _inc("model.prompt_tokens", float(prompt_tokens))
    _inc("model.completion_tokens", float(completion_tokens))
    _inc("model.cost_usd", cost_usd)
    if fallback:
        reliability_events.labels(kind="provider_fallback").inc()
        _inc("reliability.provider_fallback")


def record_evidence(
    trust_status: str, *, count: int = 1, freshness_days: float | None = None
) -> None:
    evidence_chunks.labels(trust_status=trust_status).inc(count)
    _inc(f"evidence.{trust_status}", float(count))
    if freshness_days is not None:
        evidence_freshness.observe(freshness_days)
        _inc("evidence.freshness_days", freshness_days)


def record_retrieval_hit(count: int = 1) -> None:
    retrieval_hits.inc(count)
    _inc("evidence.retrieval_hits", float(count))


def record_quality(*, verification_pass_rate: float, unknown: int, contradicted: int) -> None:
    quality_gauge.labels(metric="verification_pass_rate").set(verification_pass_rate)
    quality_gauge.labels(metric="unknown_claims").set(unknown)
    quality_gauge.labels(metric="contradicted_claims").set(contradicted)
    _inc("quality.verification_pass_rate", verification_pass_rate)
    _inc("quality.unknown_claims", float(unknown))
    _inc("quality.contradicted_claims", float(contradicted))


def record_reliability(kind: str) -> None:
    reliability_events.labels(kind=kind).inc()
    _inc(f"reliability.{kind}")


def record_cache(kind: str) -> None:
    cache_events.labels(kind=kind).inc()
    _inc(f"cache.{kind}")


def prometheus_bytes() -> tuple[bytes, str]:
    return generate_latest(registry), CONTENT_TYPE_LATEST
