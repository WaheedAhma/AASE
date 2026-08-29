"""LiteLLM ModelGateway — routes by model tier. Master doc §18."""

from __future__ import annotations

import time
from typing import Any, Literal

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.models import ModelCall

Tier = Literal["micro", "standard", "expert", "judge-family-B"]

_TIER_ALIAS = {
    "micro": lambda: settings.aase_model_micro,
    "standard": lambda: settings.aase_model_standard,
    "expert": lambda: settings.aase_model_expert,
    "judge-family-B": lambda: settings.aase_model_judge_b,
}


class ModelGateway:
    def __init__(self, db: Session | None = None) -> None:
        self.db = db
        self.base = settings.litellm_base_url.rstrip("/")
        self.headers = {
            "Authorization": f"Bearer {settings.litellm_master_key}",
            "Content-Type": "application/json",
        }

    def alias_for(self, tier: Tier) -> str:
        return _TIER_ALIAS[tier]()

    def complete(
        self,
        *,
        tier: Tier,
        messages: list[dict[str, str]],
        run_id: str | None = None,
        max_tokens: int = 800,
        temperature: float = 0.2,
    ) -> dict[str, Any]:
        alias = self.alias_for(tier)
        payload = {
            "model": alias,
            "messages": messages,
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        started = time.perf_counter()
        with httpx.Client(timeout=60.0) as client:
            response = client.post(
                f"{self.base}/v1/chat/completions",
                headers=self.headers,
                json=payload,
            )
            response.raise_for_status()
            body = response.json()
        latency_ms = (time.perf_counter() - started) * 1000
        usage = body.get("usage") or {}
        prompt_tokens = int(usage.get("prompt_tokens") or 0)
        completion_tokens = int(usage.get("completion_tokens") or 0)
        cost = (
            prompt_tokens / 1_000_000 * settings.price_input_usd_per_m
            + completion_tokens / 1_000_000 * settings.price_output_usd_per_m
        )
        if self.db is not None:
            self.db.add(
                ModelCall(
                    run_id=run_id,
                    tier=tier,
                    model_alias=alias,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    latency_ms=latency_ms,
                    cost_usd=cost,
                )
            )
            if run_id:
                from app.models import Run

                run = self.db.get(Run, run_id)
                if run is not None:
                    run.running_spend_usd = float(run.running_spend_usd) + cost
        result: dict[str, Any] = body
        return result
