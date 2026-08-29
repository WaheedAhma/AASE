"use client";

import { useEffect, useState } from "react";
import { api, type Run, type RunEvent } from "@/lib/api";

const LABELS: Record<string, string> = {
  CREATED: "Queued",
  NORMALIZED: "Understanding the question",
  RESEARCHING: "Gathering sources",
  FORMING_SOCIETY: "Assembling the strategy team",
  EXPLORING: "Exploring options",
  VERIFYING: "Checking claims",
  REPLAYING: "Stress-testing the winner",
  SYNTHESIZING: "Writing the recommendation",
  CANCEL_REQUESTED: "Stopping…",
  CANCELLED: "Cancelled",
  FAILED: "Failed",
  DEGRADED_COMPLETE: "Completed with limitations",
};

export function RunLiveStatus({ runId, initial }: { runId: string; initial?: Run }) {
  const [run, setRun] = useState<Run | undefined>(initial);
  const [stage, setStage] = useState(initial?.state ?? "CREATED");

  useEffect(() => {
    const source = new EventSource(api.eventsUrl(runId));
    source.addEventListener("run", (event) => {
      const payload = JSON.parse((event as MessageEvent).data) as RunEvent;
      setStage(payload.stage);
      setRun((current) =>
        current
          ? {
              ...current,
              state: payload.state,
              state_version: payload.state_version,
              running_spend_usd: payload.running_spend_usd ?? current.running_spend_usd,
            }
          : current,
      );
    });
    source.onerror = () => {
      void api.getRun(runId).then(setRun).catch(() => undefined);
    };
    return () => source.close();
  }, [runId]);

  const state = run?.state ?? "CREATED";
  const label = LABELS[state] ?? state;

  return (
    <section
      data-testid="live-status"
      className="rounded-2xl border border-white/10 bg-ink-800/80 p-6 shadow-panel"
    >
      <p className="text-xs uppercase tracking-[0.2em] text-brass-400">Live status</p>
      <h2 className="mt-2 font-serif text-2xl text-paper">{label}</h2>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm text-paper/70">
        <div>
          <dt className="text-paper/40">Engine state</dt>
          <dd data-testid="run-state" className="font-medium text-paper">
            {state}
          </dd>
        </div>
        <div>
          <dt className="text-paper/40">Stage</dt>
          <dd data-testid="run-stage">{stage}</dd>
        </div>
        <div>
          <dt className="text-paper/40">Running spend</dt>
          <dd>${(run?.running_spend_usd ?? 0).toFixed(4)}</dd>
        </div>
        <div>
          <dt className="text-paper/40">Estimate (not a promise)</dt>
          <dd>
            {run?.estimated_cost_usd != null ? `$${run.estimated_cost_usd.toFixed(2)}` : "Not set"}
          </dd>
        </div>
      </dl>
      <button
        type="button"
        className="mt-6 rounded-full border border-clay/50 px-4 py-2 text-sm text-clay hover:bg-clay/10"
        onClick={() => void api.cancelRun(runId).then(setRun)}
      >
        Cancel this run
      </button>
    </section>
  );
}
