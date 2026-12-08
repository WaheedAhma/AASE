"""Built prompts every live agent sees. Evidence stays in packs, not in system text."""

from __future__ import annotations

from typing import Any

from app.schemas.contracts import AgentSpec

MEETING_SYSTEM = "You are in a product-launch meeting. Speak as your role only."
CONSENSUS_SYSTEM = "Summarize a launch meeting in 3 sentences. No success probability."
REPORT_SYSTEM = "You are a careful product-launch editor. JSON only. No success probability."


def compose_meeting_user(
    spec: AgentSpec,
    *,
    query: str,
    opening: str,
    history: str,
    round_no: int,
    prior_memory: str | None = None,
) -> str:
    body = (
        f"Founder question: {query}\n"
        f"You are {spec.role} named {spec.id}. Viewpoint: {spec.viewpoint}.\n"
        f"Your opening position: {opening}\n"
        f"Meeting so far (latest teammates only):\n{history}\n"
        f"This is round {round_no} of a full-team meeting. Reply in 2 short sentences. "
        "Name the teammate you disagree or agree with. "
        "Do not give a chance-of-success percentage. Do not invent market numbers."
    )
    extra = (prior_memory or "").strip()
    if extra:
        body = f"{body}\n\n{extra}"
    return body


def memory_rule(scope: str) -> str:
    if scope == "private":
        return "This agent may only keep its own messages. It cannot read another agent's private memory."
    if scope == "shared":
        return "This agent may write into shared memory. Explore still does not dump every source into one chat."
    return "This agent may see same-role (team) messages, not the whole society's private notes."


def intake_for_spec(spec: AgentSpec) -> dict[str, Any]:
    return {
        "system_prompt": MEETING_SYSTEM,
        "role_prompt": (
            f"You are {spec.role} named {spec.id}. "
            f"Viewpoint: {spec.viewpoint}. Objective: {spec.objective}"
        ),
        "user_prompt_shape": compose_meeting_user(
            spec,
            query="{founder_question}",
            opening="{opening_from_explore}",
            history="{last_4_teammate_lines}",
            round_no=1,
        ),
        "data_inputs": [
            "Founder question",
            "Trusted evidence pack (used to write the opening; not pasted into the live meeting system prompt)",
            "Opening recommendation from explore",
            "Last 4 teammate lines in the meeting",
        ],
        "memory_scope": spec.memory_scope,
        "memory_rule": memory_rule(spec.memory_scope),
        "forbidden_behaviors": list(spec.forbidden_behaviors),
        "allowed_tools": list(spec.allowed_tools),
        "model_tier": spec.model_tier,
    }
