"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { IcsNotice } from "@/components/IcsNotice";
import { api, type Mode, type Profile } from "@/lib/api";

const MODES: { value: Mode; label: string; hint: string }[] = [
  { value: "combined", label: "What happens, then what should we do?", hint: "Best for product-launch decisions" },
  { value: "solve", label: "What should we do?", hint: "Compare actions" },
  { value: "predict", label: "What is likely if X happens?", hint: "Scenario exploration" },
  { value: "strategy", label: "Which option is strongest?", hint: "Head-to-head strategies" },
  { value: "risk", label: "What can go wrong?", hint: "Red-team the plan" },
  { value: "research", label: "What do we know first?", hint: "Evidence before deciding" },
];

const PROFILES: { value: Profile; label: string }[] = [
  { value: "fast", label: "Quick look" },
  { value: "standard", label: "Standard (recommended)" },
  { value: "deep", label: "Deep dive" },
];

export function NewRunForm({
  projectId,
  variant = "default",
}: {
  projectId: string;
  variant?: "default" | "world";
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setPending(true);
    const data = new FormData(event.currentTarget);
    const maxCostRaw = String(data.get("max_cost_usd") ?? "").trim();
    const maxLatencyRaw = String(data.get("max_latency_seconds") ?? "").trim();
    const constraints = String(data.get("constraints") ?? "")
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
    try {
      const run = await api.createRun({
        project_id: projectId,
        query: data.get("query"),
        objective: data.get("objective") || undefined,
        mode: data.get("mode"),
        profile: data.get("profile"),
        domain: "product_launch",
        constraints,
        geography: String(data.get("geography") ?? "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        limits: {
          max_cost_usd: maxCostRaw ? Number(maxCostRaw) : null,
          max_latency_seconds: maxLatencyRaw ? Number(maxLatencyRaw) : null,
        },
      });
      router.push(`/workspace/${projectId}/runs/${run.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start the run");
    } finally {
      setPending(false);
    }
  }

  if (variant === "world") {
    return (
      <form onSubmit={onSubmit} className="space-y-4" data-testid="new-run-form">
        <div className="world-glass flex w-full flex-col overflow-hidden rounded-[1.75rem] border border-white/10 sm:flex-row sm:items-stretch">
          <label className="block min-w-0 flex-1 px-5 py-4">
            <span className="text-[10px] uppercase tracking-[0.22em] text-neon-cyan/80">
              What do you want to understand, decide, or simulate?
            </span>
            <textarea
              name="query"
              required
              rows={2}
              placeholder="Should we move upmarket with a new tiered SaaS pricing model for mid-market customers in North America?"
              className="mt-2 w-full resize-none bg-transparent font-display text-xl leading-snug text-paper outline-none placeholder:text-paper/30"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="world-cta m-3 shrink-0 self-stretch rounded-2xl px-7 py-4 text-sm disabled:opacity-50 sm:min-w-[10.5rem]"
          >
            {pending ? "Starting…" : "Build Analysis →"}
          </button>
        </div>
        <details className="w-full rounded-xl border border-white/10 bg-black/20 p-3">
          <summary className="cursor-pointer text-xs uppercase tracking-[0.14em] text-paper/50">
            Objective, constraints, and depth
          </summary>
          <div className="mt-4 space-y-4">
            <IcsNotice />
            <label className="block space-y-2">
              <span className="text-sm text-paper/60">What would a good outcome look like?</span>
              <input
                name="objective"
                placeholder="Maximize 24-month risk-adjusted adoption"
                className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none focus:border-neon-cyan"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm text-paper/60">Constraints (one per line)</span>
              <textarea
                name="constraints"
                rows={3}
                placeholder={"budget <= 2M EUR\nmust respect German data-protection rules"}
                className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none focus:border-neon-cyan"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm text-paper/60">Geography</span>
              <input
                name="geography"
                defaultValue="Germany"
                className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none focus:border-neon-cyan"
              />
            </label>
            <label className="block space-y-2">
              <span className="text-sm text-paper/60">Depth</span>
              <select
                name="profile"
                defaultValue="standard"
                className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none"
              >
                {PROFILES.map((profile) => (
                  <option key={profile.value} value={profile.value}>
                    {profile.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block space-y-2">
                <span className="text-sm text-paper/60">Spend cap (USD, optional)</span>
                <input
                  name="max_cost_usd"
                  type="number"
                  step="0.01"
                  className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none"
                />
              </label>
              <label className="block space-y-2">
                <span className="text-sm text-paper/60">Time cap (seconds, optional)</span>
                <input
                  name="max_latency_seconds"
                  type="number"
                  className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none"
                />
              </label>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm text-paper/60">Kind of question</legend>
              {MODES.map((mode) => (
                <label key={mode.value} className="flex items-start gap-3 rounded-xl border border-white/5 p-3">
                  <input type="radio" name="mode" value={mode.value} defaultChecked={mode.value === "combined"} />
                  <span>
                    <span className="block text-sm text-paper">{mode.label}</span>
                    <span className="text-xs text-paper/40">{mode.hint}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </div>
        </details>
        {error ? (
          <p role="alert" className="text-sm text-clay">
            {error}
          </p>
        ) : null}
      </form>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6" data-testid="new-run-form">
      <IcsNotice />
      <label className="block space-y-2">
        <span className="text-sm text-paper/60">The business question</span>
        <textarea
          name="query"
          required
          rows={4}
          placeholder="Should we launch Product X in Germany this year with a EUR 2M budget?"
          className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 text-paper outline-none focus:border-brass-500"
        />
      </label>
      <label className="block space-y-2">
        <span className="text-sm text-paper/60">What would a good outcome look like?</span>
        <input
          name="objective"
          placeholder="Maximize 24-month risk-adjusted adoption"
          className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none focus:border-brass-500"
        />
      </label>
      <label className="block space-y-2">
        <span className="text-sm text-paper/60">Constraints (one per line)</span>
        <textarea
          name="constraints"
          rows={3}
          placeholder={"budget <= 2M EUR\nmust respect German data-protection rules"}
          className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none focus:border-brass-500"
        />
      </label>
      <label className="block space-y-2">
        <span className="text-sm text-paper/60">Geography</span>
        <input
          name="geography"
          defaultValue="Germany"
          className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none focus:border-brass-500"
        />
      </label>
      <fieldset className="space-y-2">
        <legend className="text-sm text-paper/60">Kind of question</legend>
        {MODES.map((mode) => (
          <label key={mode.value} className="flex items-start gap-3 rounded-xl border border-white/5 p-3">
            <input type="radio" name="mode" value={mode.value} defaultChecked={mode.value === "combined"} />
            <span>
              <span className="block text-sm text-paper">{mode.label}</span>
              <span className="text-xs text-paper/40">{mode.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="block space-y-2">
        <span className="text-sm text-paper/60">Depth</span>
        <select
          name="profile"
          defaultValue="standard"
          className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none"
        >
          {PROFILES.map((profile) => (
            <option key={profile.value} value={profile.value}>
              {profile.label}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-2">
          <span className="text-sm text-paper/60">Spend cap (USD, optional)</span>
          <input
            name="max_cost_usd"
            type="number"
            step="0.01"
            placeholder="No promise until measured"
            className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none"
          />
        </label>
        <label className="block space-y-2">
          <span className="text-sm text-paper/60">Time cap (seconds, optional)</span>
          <input
            name="max_latency_seconds"
            type="number"
            placeholder="Leave blank"
            className="w-full rounded-xl border border-white/10 bg-ink-900 px-4 py-3 outline-none"
          />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-clay">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-brass-500 px-6 py-3 text-sm font-medium text-ink-950 hover:bg-brass-400 disabled:opacity-50"
      >
        {pending ? "Starting…" : "Ask the strategy team"}
      </button>
    </form>
  );
}
