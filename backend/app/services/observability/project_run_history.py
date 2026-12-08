"""Project run history: read-only aggregation of persisted run observability. Not a ranking."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from app.models import Project, Run
from app.services.observability.run_comparison import _numeric, _run_metrics
from app.services.state_machine import TERMINAL, RunState

HISTORY_NOTE = (
    "Review recorded run activity and changes across this project. "
    "These metrics describe observable participation and telemetry. "
    "They do not measure intelligence, reasoning quality, or run quality."
)
DEFAULT_LIMIT = 20
MAX_LIMIT = 100
SORT_FIELDS = frozenset(
    {
        "started_at",
        "duration",
        "activity_count",
        "communications",
        "memory_used",
        "model_calls",
        "execution_duration",
    }
)
TREND_METRICS = (
    ("activity", "activity_count"),
    ("communications", "communication_count"),
    ("memory_used", "memory_used"),
    ("model_calls", "model_calls"),
    ("execution_duration", "execution_duration"),
    ("contribution_units", "contribution_units"),
    ("evidence_refs", "evidence_refs"),
)
STATE_ALIASES = {
    "completed": "SYNTHESIZING",
    "synthesizing": "SYNTHESIZING",
    "failed": "FAILED",
    "cancelled": "CANCELLED",
    "canceled": "CANCELLED",
    "degraded": "DEGRADED_COMPLETE",
    "degraded_complete": "DEGRADED_COMPLETE",
}


def _parse_ts(value: str | None) -> datetime | None:
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=UTC)
    return parsed


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _direction(delta: float | None, comparable: bool) -> str:
    if not comparable or delta is None:
        return "not comparable"
    if delta > 0:
        return "increased"
    if delta < 0:
        return "decreased"
    return "unchanged"


def _matches_state(run: Run, state: str | None) -> bool:
    if not state or state.lower() in {"all", "*"}:
        return True
    raw = state.strip()
    alias = STATE_ALIASES.get(raw.lower(), raw)
    if alias.lower() == "active":
        try:
            return RunState(run.state) not in TERMINAL
        except ValueError:
            return True
    return run.state == alias


def _record(snap: dict[str, Any]) -> dict[str, Any]:
    meta = snap["meta"]
    values = snap["values"]
    return {
        "run_id": meta["run_id"],
        "project_id": meta["project_id"],
        "question": meta["question"],
        "state": meta["state"],
        "started_at": meta["started_at"],
        "completed_at": meta["completed_at"],
        "duration": meta["duration"],
        "agent_count": meta["agent_count"],
        "live": meta["live"],
        "terminal": meta["terminal"],
        "activity_count": values["activity_total"],
        "communication_count": values["communications_total"],
        "conversation_count": values["conversation"],
        "exploration_count": values["exploration"],
        "proposal_count": values["proposals"],
        "critique_count": values["critiques"],
        "steer_count": values["steer"],
        "memory_stored": values["memory_stored"],
        "memory_used": values["memory_used"],
        "model_calls": values["model_calls"],
        "model_tokens": values["model_tokens"],
        "model_cost": values["model_cost"],
        "model_latency": values["model_latency"],
        "execution_count": values["execution_count"],
        "execution_duration": values["execution_duration"],
        "evidence_refs": values["evidence_refs"],
        "candidate_count": values["candidate_count"],
        "contribution_units": values["contribution_units"],
        "contribution_percentage": values["contribution_percentage"],
        "decision_influence": snap["decision_influence"],
    }


def _sort_key(row: dict[str, Any], field: str) -> tuple[Any, ...]:
    started = row.get("started_at") or ""
    run_id = row.get("run_id") or ""
    if field == "duration":
        dur = row["duration"]
        return (0 if dur is None else 1, dur or 0, started, run_id)
    if field == "activity_count":
        return (row["activity_count"], started, run_id)
    if field == "communications":
        return (row["communication_count"], started, run_id)
    if field == "memory_used":
        return (row["memory_used"], started, run_id)
    if field == "model_calls":
        return (row["model_calls"], started, run_id)
    if field == "execution_duration":
        dur = row["execution_duration"]
        return (0 if dur is None else 1, dur or 0, started, run_id)
    return (started, run_id)


def _optional_sum(values: list[Any]) -> Any:
    present = [value for value in values if value is not None]
    if not present:
        return None
    return sum(present)


def _attach_changes(rows: list[dict[str, Any]]) -> None:
    previous: dict[str, Any] | None = None
    for row in rows:
        changes: dict[str, Any] = {}
        for label, field in TREND_METRICS:
            prior = None if previous is None else previous.get(field)
            pack = _numeric(prior, row.get(field))
            changes[label] = {
                "previous": pack["run_a_value"],
                "current": pack["run_b_value"],
                "delta": pack["delta"],
                "percentage_change": pack["percentage_change"],
                "comparable": pack["comparable"],
                "direction": _direction(pack["delta"], pack["comparable"]),
            }
        row["changes"] = changes
        previous = row


def _trend_summary(rows: list[dict[str, Any]]) -> dict[str, Any]:
    out: dict[str, Any] = {}
    for label, _field in TREND_METRICS:
        increased = decreased = unchanged = not_comparable = 0
        last = None
        for row in rows:
            item = (row.get("changes") or {}).get(label) or {}
            if not item.get("comparable"):
                not_comparable += 1
                continue
            last = item
            delta = item.get("delta")
            if delta is None:
                not_comparable += 1
            elif delta > 0:
                increased += 1
            elif delta < 0:
                decreased += 1
            else:
                unchanged += 1
        out[label] = {
            "increased": increased,
            "decreased": decreased,
            "unchanged": unchanged,
            "not_comparable": not_comparable,
            "latest_delta": None if last is None else last.get("delta"),
            "latest_percentage_change": None if last is None else last.get("percentage_change"),
            "latest_direction": None if last is None else last.get("direction"),
            "comparable": last is not None and bool(last.get("comparable")),
        }
    return out


def _state_distribution(runs: list[Run]) -> dict[str, int]:
    counts: dict[str, int] = {}
    for run in runs:
        key = run.state or "unknown"
        counts[key] = counts.get(key, 0) + 1
    return dict(sorted(counts.items()))


def _summary(filtered: list[Run], page: list[dict[str, Any]]) -> dict[str, Any]:
    completed = failed = cancelled = degraded = active = synthesizing = 0
    for run in filtered:
        try:
            state = RunState(run.state)
        except ValueError:
            active += 1
            continue
        if state == RunState.SYNTHESIZING:
            completed += 1
            synthesizing += 1
        elif state == RunState.FAILED:
            failed += 1
        elif state == RunState.CANCELLED:
            cancelled += 1
        elif state == RunState.DEGRADED_COMPLETE:
            degraded += 1
        elif state not in TERMINAL:
            active += 1
        else:
            active += 1
    exec_durs = [row["execution_duration"] for row in page]
    evidence = [row["evidence_refs"] for row in page]
    return {
        "total_runs": len(filtered),
        "completed_runs": completed,
        "failed_runs": failed,
        "cancelled_runs": cancelled,
        "degraded_runs": degraded,
        "active_runs": active,
        "synthesizing_runs": synthesizing,
        "total_activity": sum(row["activity_count"] for row in page),
        "total_communications": sum(row["communication_count"] for row in page),
        "total_model_calls": sum(row["model_calls"] for row in page),
        "total_memory_used": sum(row["memory_used"] for row in page),
        "total_execution_duration": _optional_sum(exec_durs),
        "total_evidence_refs": _optional_sum(evidence),
    }


def build_project_run_history(
    db: Session,
    project: Project,
    *,
    limit: int = DEFAULT_LIMIT,
    offset: int = 0,
    from_ts: str | None = None,
    to_ts: str | None = None,
    state: str | None = None,
    sort_by: str = "started_at",
    order: str = "desc",
) -> dict[str, Any]:
    start = _parse_ts(from_ts)
    end = _parse_ts(to_ts)
    rows = db.query(Run).filter(Run.project_id == project.id).all()
    filtered: list[Run] = []
    for run in rows:
        stamp = _aware(run.created_at)
        if start is not None and (stamp is None or stamp < start):
            continue
        if end is not None and (stamp is None or stamp > end):
            continue
        if not _matches_state(run, state):
            continue
        filtered.append(run)
    filtered.sort(
        key=lambda run: (_aware(run.created_at) or datetime(1, 1, 1, tzinfo=UTC), run.id),
        reverse=True,
    )
    safe_off = max(0, offset)
    safe_lim = min(max(1, limit), MAX_LIMIT)
    window = filtered[safe_off : safe_off + safe_lim]
    records = [_record(_run_metrics(db, run)) for run in window]
    chrono = sorted(records, key=lambda row: (row.get("started_at") or "", row.get("run_id") or ""))
    _attach_changes(chrono)
    by_id = {row["run_id"]: row for row in chrono}
    display = [by_id[row["run_id"]] for row in records]
    if sort_by in SORT_FIELDS:
        field = sort_by
        reverse = str(order).lower() != "asc"
    else:
        field = "started_at"
        reverse = True
    display.sort(key=lambda row: _sort_key(row, field), reverse=reverse)
    return {
        "project_id": project.id,
        "note": HISTORY_NOTE,
        "runs": display,
        "summary": _summary(filtered, chrono),
        "trends": _trend_summary(chrono),
        "state_distribution": _state_distribution(filtered),
        "sort_by": field,
        "order": "desc" if reverse else "asc",
        "filtered_count": len(filtered),
        "limit": safe_lim,
        "offset": safe_off,
    }
