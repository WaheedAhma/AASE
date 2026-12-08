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

const PIPELINE = [
  "Input",
  "Normalize",
  "Route",
  "Research",
  "Trust gate",
  "Evidence",
  "Strategy team",
  "Explore",
  "Critic",
  "Tournament",
  "Verify",
  "Replay",
  "Recommendation",
  "Follow-up",
];

export function RunLiveStatus({
  runId,
  initial,
  disableEventSource = false,
}: {
  runId: string;
  initial?: Run;
  disableEventSource?: boolean;
}) {
  const [run, setRun] = useState<Run | undefined>(initial);
  const [stage, setStage] = useState(initial?.state ?? "CREATED");
  const [agents, setAgents] = useState(0);
  const [evidence, setEvidence] = useState(0);
  const [branches, setBranches] = useState({ built: 0, expected: 3 });
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [steer, setSteer] = useState("");
  const [steerMsg, setSteerMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initial) {
      setRun(initial);
      setStage(initial.state);
    }
  }, [initial]);

  useEffect(() => {
    void api.getProgress(runId).then((row) => {
      setAgents(row.agent_count);
      setEvidence(row.evidence_count);
      setBranches(row.branch_progress);
    }).catch(() => undefined);
    if (disableEventSource) return;
    const source = new EventSource(api.eventsUrl(runId));
    source.addEventListener("run", (event) => {
      const payload = JSON.parse((event as MessageEvent).data) as RunEvent;
      setStage(payload.stage);
      if (payload.agent_count != null) setAgents(payload.agent_count);
      if (payload.evidence_count != null) setEvidence(payload.evidence_count);
      if (payload.branch_progress) setBranches(payload.branch_progress);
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
  }, [disableEventSource, runId]);

  const state = run?.state ?? "CREATED";
  const label = LABELS[state] ?? state;

  return (
    <section
      data-testid="live-status"
      className="rounded-2xl border border-white/10 bg-ink-800/80 p-6 shadow-panel"
    >
      <p className="text-xs uppercase tracking-[0.2em] text-brass-400">Live status</p>
      <h2 className="mt-2 font-serif text-2xl text-paper">{label}</h2>
      <p className="mt-2 text-xs text-paper/45" data-testid="pipeline-stages">
        {PIPELINE.join(" → ")}
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-4 text-sm text-paper/70">
        <div>
          <dt className="text-paper/40">Stage</dt>
          <dd data-testid="run-stage">{stage}</dd>
        </div>
        <div>
          <dt className="text-paper/40">Engine state</dt>
          <dd data-testid="run-state" className="font-medium text-paper">
            {state}
          </dd>
        </div>
        <div>
          <dt className="text-paper/40">People on the strategy team</dt>
          <dd data-testid="agent-count">{agents}</dd>
        </div>
        <div>
          <dt className="text-paper/40">Sources gathered</dt>
          <dd data-testid="evidence-count">{evidence}</dd>
        </div>
        <div>
          <dt className="text-paper/40">Scenario branches</dt>
          <dd data-testid="branch-progress">
            {branches.built} of {branches.expected}
          </dd>
        </div>
        <div>
          <dt className="text-paper/40">Running spend</dt>
          <dd data-testid="running-spend">${(run?.running_spend_usd ?? 0).toFixed(4)}</dd>
        </div>
      </dl>
      {state === "FAILED" ? (
        <p className="mt-4 rounded-xl border border-clay/40 p-4 text-sm text-paper/80" data-testid="fail-reason">
          The team stopped before a recommendation was ready (an internal limit during option
          generation). This is not a verdict on your business. Go back and start a <strong>New
          question</strong> — the engine will try again.
        </p>
      ) : null}
      {state === "CANCELLED" ? (
        <p className="mt-4 text-sm text-clay" data-testid="cancel-reason">
          This run was cancelled{run?.cancel_reason ? `: ${run.cancel_reason}` : "."}
        </p>
      ) : null}
      {["FAILED", "CANCELLED", "SYNTHESIZING", "DEGRADED_COMPLETE"].includes(state) ? null : (
      <div className="mt-6 space-y-3">
        {confirmCancel ? (
          <div data-testid="cancel-confirm" className="rounded-xl border border-clay/40 p-4">
            <p className="text-sm text-paper">Stop this run? The team will not finish the recommendation.</p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                className="rounded-full bg-clay/20 px-4 py-2 text-sm text-clay"
                onClick={() =>
                  void api.cancelRun(runId, "user_cancelled").then((row) => {
                    setRun(row);
                    setConfirmCancel(false);
                  })
                }
              >
                Yes, cancel
              </button>
              <button
                type="button"
                className="rounded-full border border-white/20 px-4 py-2 text-sm"
                onClick={() => setConfirmCancel(false)}
              >
                Keep going
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="rounded-full border border-clay/50 px-4 py-2 text-sm text-clay hover:bg-clay/10"
            onClick={() => setConfirmCancel(true)}
          >
            Cancel this run
          </button>
        )}
        <form
          className="rounded-xl border border-white/10 p-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!steer.trim()) return;
            void api
              .steerRun(runId, steer.trim())
              .then(() => {
                setSteerMsg("Noted. The strategy team will use this on the next pass.");
                setSteer("");
              })
              .catch(() => setSteerMsg("Steering is only available while the team is still working."));
          }}
        >
          <label className="text-xs uppercase tracking-[0.16em] text-paper/40" htmlFor="steer">
            Optional clarification (advanced)
          </label>
          <textarea
            id="steer"
            data-testid="steer-input"
            className="mt-2 w-full rounded-lg bg-ink-950 p-2 text-sm text-paper"
            rows={2}
            value={steer}
            onChange={(event) => setSteer(event.target.value)}
            placeholder="e.g. Keep CAC under 40 EUR"
          />
          <button type="submit" className="mt-2 text-xs text-brass-400">
            Send to the team
          </button>
          {steerMsg ? <p className="mt-2 text-xs text-paper/50">{steerMsg}</p> : null}
        </form>
      </div>
      )}
    </section>
  );
}
