"""LiteLLM ModelGateway — routes by model tier. Master doc §18 / §23."""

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

_FALLBACK_CHAIN: dict[str, list[Tier]] = {
    "expert": ["standard", "micro"],
    "standard": ["micro"],
    "judge-family-B": ["standard", "micro"],
    "micro": [],
}


_QWEN_COMPAT: dict[str, str] = {
    "aase-micro": "qwen-turbo",
    "aase-standard": "qwen-plus",
    "aase-expert": "qwen-max",
    "aase-judge-family-b": "qwen-turbo",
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

    def _post_dashscope(self, alias: str, payload: dict[str, Any]) -> dict[str, Any]:
        key = (settings.dashscope_api_key or "").strip()
        if not key:
            raise RuntimeError("dashscope_api_key missing")
        qwen = _QWEN_COMPAT.get(alias, "qwen-plus")
        body = {**payload, "model": qwen}
        bases = [
            settings.dashscope_base_url.rstrip("/"),
            "https://dashscope.aliyuncs.com/compatible-mode/v1",
            "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
        ]
        seen: set[str] = set()
        last: httpx.HTTPError | None = None
        for base in bases:
            if base in seen:
                continue
            seen.add(base)
            try:
                with httpx.Client(timeout=60.0) as client:
                    response = client.post(
                        f"{base}/chat/completions",
                        headers={
                            "Authorization": f"Bearer {key}",
                            "Content-Type": "application/json",
                        },
                        json=body,
                    )
                    response.raise_for_status()
                    return response.json()
            except httpx.HTTPError as exc:
                last = exc
                continue
        if last is not None:
            raise last
        raise RuntimeError("dashscope request failed")

    def _post(self, alias: str, payload: dict[str, Any]) -> dict[str, Any]:
        try:
            with httpx.Client(timeout=4.0) as client:
                response = client.post(
                    f"{self.base}/v1/chat/completions",
                    headers=self.headers,
                    json=payload,
                )
                response.raise_for_status()
                return response.json()
        except (httpx.HTTPError, ValueError):
            return self._post_dashscope(alias, payload)

    def complete(
        self,
        *,
        tier: Tier,
        messages: list[dict[str, str]],
        run_id: str | None = None,
        max_tokens: int = 800,
        temperature: float = 0.2,
        agent_id: str | None = None,
    ) -> dict[str, Any]:
        chain: list[Tier] = [tier, *_FALLBACK_CHAIN.get(tier, [])]
        last_error: Exception | None = None
        used: Tier = tier
        fallback_from: str | None = None
        body: dict[str, Any] = {}
        started = time.perf_counter()
        for candidate in chain:
            alias = self.alias_for(candidate)
            payload = {
                "model": alias,
                "messages": messages,
                "max_tokens": max_tokens,
                "temperature": temperature,
            }
            try:
                body = self._post(alias, payload)
                used = candidate
                if candidate != tier:
                    fallback_from = tier
                break
            except (httpx.HTTPError, ValueError) as exc:
                last_error = exc
                continue
        else:
            if last_error is not None:
                raise last_error
            raise RuntimeError("model gateway exhausted fallbacks")

        latency_ms = (time.perf_counter() - started) * 1000
        usage = body.get("usage") or {}
        prompt_tokens = int(usage.get("prompt_tokens") or 0)
        completion_tokens = int(usage.get("completion_tokens") or 0)
        cost = (
            prompt_tokens / 1_000_000 * settings.price_input_usd_per_m
            + completion_tokens / 1_000_000 * settings.price_output_usd_per_m
        )
        alias_used = self.alias_for(used)
        from app.services.telemetry import record_model_usage

        record_model_usage(
            tier=used,
            model=alias_used,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cost_usd=cost,
            fallback=fallback_from is not None,
        )
        if self.db is not None:
            self.db.add(
                ModelCall(
                    run_id=run_id,
                    tier=used,
                    model_alias=alias_used,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    latency_ms=latency_ms,
                    cost_usd=cost,
                    fallback_from=fallback_from,
                    agent_id=agent_id,
                )
            )
            if run_id:
                from app.models import Run

                run = self.db.get(Run, run_id)
                if run is not None:
                    run.running_spend_usd = float(run.running_spend_usd) + cost
        result: dict[str, Any] = body
        if fallback_from:
            result["aase_degraded_model_tier"] = used
            result["aase_fallback_from"] = fallback_from
        return result
