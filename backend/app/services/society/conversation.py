"""All-society debate: every agent replies to teammates, then a working agreement."""

from __future__ import annotations

import logging
import time
from datetime import UTC, datetime
from typing import Any

import httpx
from sqlalchemy.orm import Session

from app import config as configmod
from app.models import AgentEvent, Run
from app.schemas.contracts import AgentSpec
from app.services.events import emit
from app.services.gateway import ModelGateway
from app.services.observability.execution import persist_execution_event
from app.services.observability.live import AGENT_COMPLETED, AGENT_FAILED, AGENT_STARTED, broadcast_agent_event
from app.services.society.persistent_memory import persist_consensus_memory
from app.services.society.prompts import MEETING_SYSTEM, CONSENSUS_SYSTEM, compose_meeting_user

log = logging.getLogger("aase.society.conversation")

ROUNDS = 1


def pick_panel(agents: list[AgentSpec]) -> list[AgentSpec]:
    """Every formed agent joins the meeting (one speaking round)."""
    return list(agents)


def _opening_map(openings: list[dict[str, Any]]) -> dict[str, str]:
    out: dict[str, str] = {}
    for row in openings:
        agent_id = str(row.get("agent_id") or "")
        rec = str(row.get("recommendation") or "").strip()
        if agent_id and rec:
            out[agent_id] = rec
    return out


def _stub_turn(
    speaker: AgentSpec,
    *,
    round_no: int,
    openings: dict[str, str],
    last_peer: str,
) -> str:
    mine = openings.get(speaker.id, speaker.objective)
    peer = last_peer or "a teammate has not spoken yet"
    return (
        f"Round {round_no}: I am {speaker.role} ({speaker.id}). "
        f"I heard: {peer[:180]} "
        f"My seat still says: {mine[:180]} "
        "We should not skip disagreement — a small controlled test is the only way "
        "to learn without a full launch."
    )


def _live_turn(
    db: Session,
    run: Run,
    speaker: AgentSpec,
    *,
    round_no: int,
    transcript: list[str],
    openings: dict[str, str],
    prior_memory: str | None = None,
) -> str:
    history = "\n".join(transcript[-4:]) or "(no replies yet)"
    prompt = compose_meeting_user(
        speaker,
        query=run.query,
        opening=openings.get(speaker.id, speaker.objective),
        history=history,
        round_no=round_no,
        prior_memory=prior_memory,
    )
    body = ModelGateway(db).complete(
        tier="micro",
        messages=[
            {"role": "system", "content": MEETING_SYSTEM},
            {"role": "user", "content": prompt},
        ],
        run_id=run.id,
        max_tokens=220,
        temperature=0.4,
        agent_id=speaker.id,
    )
    choices = body.get("choices") or []
    message = (choices[0] or {}).get("message") or {}
    text = str(message.get("content") or "").strip()
    peer = transcript[-1] if transcript else ""
    return text or _stub_turn(
        speaker, round_no=round_no, openings=openings, last_peer=peer
    )


def run_agent_conversation(
    db: Session,
    run: Run,
    agents: list[AgentSpec],
    openings: list[dict[str, Any]],
    memory_by_agent: dict[str, dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    panel = pick_panel(agents)
    opening_map = _opening_map(openings)
    transcript: list[str] = []
    turns: list[dict[str, Any]] = []
    last_peer = ""

    for round_no in range(1, ROUNDS + 1):
        for speaker in panel:
            started = datetime.now(UTC)
            clock = time.perf_counter()
            turn_status = "unknown"
            try:
                try:
                    broadcast_agent_event(
                        db,
                        run,
                        AGENT_STARTED,
                        agent_id=speaker.id,
                        role=speaker.role,
                        extra={"agent_stage": "meeting"},
                    )
                except Exception:
                    log.exception(
                        "meeting agent_started sse failed agent_id=%s run_id=%s",
                        speaker.id,
                        run.id,
                    )
                if configmod.settings.aase_live_llm:
                    text = _live_turn(
                        db,
                        run,
                        speaker,
                        round_no=round_no,
                        transcript=transcript,
                        openings=opening_map,
                        prior_memory=str((memory_by_agent or {}).get(speaker.id, {}).get("formatted") or ""),
                    )
                else:
                    text = _stub_turn(
                        speaker,
                        round_no=round_no,
                        openings=opening_map,
                        last_peer=last_peer,
                    )
                turn_status = "success"
            except (httpx.HTTPError, OSError, RuntimeError, ValueError, TypeError):
                turn_status = "failed"
                text = _stub_turn(
                    speaker,
                    round_no=round_no,
                    openings=opening_map,
                    last_peer=last_peer,
                )
            duration_ms = (time.perf_counter() - clock) * 1000
            line = f"{speaker.id} ({speaker.role}): {text}"
            transcript.append(line)
            last_peer = text
            payload = {
                "round": round_no,
                "speaker_id": speaker.id,
                "speaker_role": speaker.role,
                "text": text,
                "addressed_to": "all_agents",
            }
            turns.append(payload)
            db.add(
                AgentEvent(
                    run_id=run.id,
                    agent_id=speaker.id,
                    event_type="conversation",
                    payload=payload,
                )
            )
            try:
                persist_execution_event(
                    db,
                    run.id,
                    speaker.id,
                    {
                        "kind": "conversation",
                        "started_at": started.isoformat(),
                        "completed_at": datetime.now(UTC).isoformat(),
                        "duration_ms": duration_ms,
                        "status": turn_status,
                    },
                )
            except Exception:
                log.exception(
                    "execution observability persist failed agent_id=%s run_id=%s",
                    speaker.id,
                    run.id,
                )
            try:
                broadcast_agent_event(
                    db,
                    run,
                    "conversation",
                    agent_id=speaker.id,
                    role=speaker.role,
                    persist=False,
                    extra={
                        "agent_stage": "meeting",
                        "round": round_no,
                        "speaker_id": speaker.id,
                    },
                )
                broadcast_agent_event(
                    db,
                    run,
                    AGENT_FAILED if turn_status == "failed" else AGENT_COMPLETED,
                    agent_id=speaker.id,
                    role=speaker.role,
                    extra={"agent_stage": "meeting"},
                )
            except Exception:
                log.exception(
                    "meeting lifecycle sse failed agent_id=%s run_id=%s",
                    speaker.id,
                    run.id,
                )

    roles = sorted({spec.role for spec in panel})
    agreement = (
        f"After the full team spoke ({len(turns)} turns; roles: {', '.join(roles)}), "
        "they still disagree. Working agreement: run a small controlled test "
        "instead of a full launch until stronger evidence lands."
    )
    if configmod.settings.aase_live_llm:
        try:
            summary = ModelGateway(db).complete(
                tier="micro",
                messages=[
                    {
                        "role": "system",
                        "content": CONSENSUS_SYSTEM,
                    },
                    {
                        "role": "user",
                        "content": (
                            f"Question: {run.query}\n"
                            "Transcript:\n" + "\n".join(transcript[-24:])
                        ),
                    },
                ],
                run_id=run.id,
                max_tokens=280,
                temperature=0.2,
                agent_id="launch-orchestrator",
            )
            choices = summary.get("choices") or []
            message = (choices[0] or {}).get("message") or {}
            live_text = str(message.get("content") or "").strip()
            if live_text:
                agreement = live_text
        except (httpx.HTTPError, OSError, RuntimeError, ValueError, TypeError):
            pass
    consensus = {
        "round": "final",
        "speaker_id": "launch-orchestrator",
        "speaker_role": "orchestrator",
        "text": agreement,
        "addressed_to": "all",
        "kind": "consensus",
    }
    turns.append(consensus)
    consensus_event = AgentEvent(
        run_id=run.id,
        agent_id="launch-orchestrator",
        event_type="conversation",
        payload=consensus,
    )
    db.add(consensus_event)
    emit(db, run, "conversation", {"turns": len(turns), "speakers": [a.id for a in panel]})
    db.flush()
    try:
        orch = next((item for item in agents if item.id == "launch-orchestrator"), None)
        persist_consensus_memory(db, run, consensus_event, orch)
    except Exception:
        log.exception("persistent consensus memory write failed run_id=%s", run.id)
    return turns
