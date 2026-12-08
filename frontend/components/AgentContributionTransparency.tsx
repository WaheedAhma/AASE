"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentContributionTransparencyResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

function percentLabel(value: number | null | undefined, missing: string | null | undefined): string {
  if (value === null || value === undefined) {
    return missing || "Contribution percentage is not available until the run has a terminal denominator.";
  }
  return `${value}%`;
}

function timeLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
}

function connectionCopy(connection?: ConnectionStatus, live?: boolean, terminal?: boolean): string | null {
  if (connection === "interrupted") return "Connection interrupted";
  if (connection === "restored") return "Live updates restored";
  if (live) return "● Live";
  if (terminal) return "Run completed";
  return null;
}

function mapError(message: string | null | undefined): string {
  const raw = (message || "").toLowerCase();
  if (raw.includes("project not found")) return "Project not found.";
  if (raw.includes("run not found")) return "Run not found.";
  if (raw.includes("agent not found")) return "Agent not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent contribution.";
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function AgentContributionTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onRetry,
  onResetView,
  onClearSelection,
  loadContribution,
}: {
  projectId: string;
  runId: string;
  data: AgentContributionTransparencyResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadContribution?: typeof api.getAgentContributionTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadContribution) return;
    void loadContribution(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, liveTick, loadContribution, viewState?.from, viewState?.to, viewState?.limit]);

  const resolved = liveData ?? data;
  const total = resolved?.total ?? (resolved?.timeline || []).length;
  useEffect(() => {
    if (seen.current == null) {
      seen.current = total;
      return;
    }
    seen.current = total;
  }, [total, liveTick]);

  const shareHref = useMemo(
    () =>
      buildObservabilityViewUrl(
        projectId,
        {
          ...(viewState || {}),
          view: "contribution",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="contribution-transparency-loading">
        Loading agent contribution…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="contribution-transparency-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="contribution-transparency-empty">
        Select an agent to inspect contribution activity.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = resolved.selected_agent || resolved.agents.find((row) => row.agent_id === selectedAgentId) || null;
  const summary = resolved.summary;
  const inspected =
    resolved.selected_event || resolved.timeline.find((row) => row.event_id === selectedEventId) || null;
  const result = resolved.final_result;
  const verificationUnavailable = resolved.verification?.ledger_matched == null;

  return (
    <div className="space-y-8" data-testid="contribution-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Contribution</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {selected ? <p className="text-sm text-paper/70">Agent: {selected.agent_id}</p> : null}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="contribution-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
        <p className="text-sm text-paper/70">{resolved.evidence_note}</p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Share View"
            onClick={() => {
              void copyText(shareHref).then((ok) => {
                if (ok) {
                  setShareStatus("View link copied");
                  setManualUrl(null);
                } else {
                  setShareStatus("Unable to copy view link");
                  setManualUrl(shareHref);
                }
              });
            }}
          >
            Share View
          </button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Reset View" onClick={() => onResetView?.()}>
            Reset View
          </button>
          <button
            type="button"
            className="rounded-full border border-white/15 px-3 py-1 text-sm"
            aria-label="Clear Selection"
            onClick={() => onClearSelection?.()}
          >
            Clear Selection
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="contribution-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea
              aria-label="Copy URL manually"
              className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs"
              readOnly
              value={manualUrl}
              data-testid="contribution-manual-url"
            />
          </label>
        ) : null}
      </header>

      <section className="space-y-3" data-testid="contribution-agents">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Agents</h3>
        {!resolved.agents.length ? (
          <p className="text-sm text-paper/55">{resolved.empty_agents}</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {resolved.agents.map((agent) => (
              <button
                key={agent.agent_id}
                type="button"
                className={`rounded-xl border px-3 py-3 text-left text-sm ${
                  selectedAgentId === agent.agent_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                }`}
                onClick={() => onSelectAgent(agent.agent_id)}
              >
                <p>{agent.agent_id}</p>
                <p className="text-xs text-paper/45">{metric(agent.role)}</p>
                <p className="text-xs text-paper/45">Units: {metric(agent.units)}</p>
                <p className="text-xs text-paper/45">Percentage: {percentLabel(agent.percentage, resolved.empty_percentage)}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {!selectedAgentId ? (
        <p className="text-sm text-paper/55" data-testid="contribution-select-agent">
          {resolved.empty_select || "Select an agent to inspect contribution activity."}
        </p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="contribution-overview">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution Units</p>
              <p className="text-lg">{metric(summary?.units)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3" data-testid="contribution-percentage">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution Percentage</p>
              <p className="text-lg">{percentLabel(summary?.percentage, summary?.percentage_note || resolved.empty_percentage)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Meaningful activity</p>
              <p className="text-lg">{metric(summary?.meaningful_event_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Votes</p>
              <p className="text-lg">{metric(summary?.votes_cast)}</p>
            </div>
          </section>

          <section className="space-y-3" data-testid="contribution-inputs">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Activity Inputs</h3>
            <p className="text-sm text-paper/70">{resolved.activity_inputs?.note || resolved.addend_note}</p>
            <p className="text-sm text-paper/70">Meaningful events: {metric(resolved.activity_inputs?.meaningful_event_count)}</p>
            <p className="text-sm text-paper/70">Evidence references: {metric(resolved.activity_inputs?.evidence_ref_count)}</p>
            <p className="text-sm text-paper/70">Proposals: {metric(resolved.activity_inputs?.proposal_count)}</p>
            <p className="text-sm text-paper/70">Critiques: {metric(resolved.activity_inputs?.critique_count)}</p>
          </section>

          <section className="space-y-3" data-testid="contribution-evidence">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence Participation</h3>
            <p className="text-sm text-paper/70">{resolved.evidence?.note || resolved.evidence_note}</p>
            <p className="text-sm text-paper/70">Evidence references: {metric(resolved.evidence?.evidence_reference_count)}</p>
            <p className="text-sm text-paper/70">Sources: {metric(resolved.evidence?.source_count)}</p>
          </section>

          <section className="space-y-3" data-testid="contribution-proposals">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposal & Critique Activity</h3>
            {!resolved.proposals.length && !resolved.critiques.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_contribution}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.proposals.map((item) => (
                  <li key={item.event_id} className="rounded-xl border border-white/10 px-3 py-2">
                    Observable proposal activity
                    <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                  </li>
                ))}
                {resolved.critiques.map((item) => (
                  <li key={item.event_id} className="rounded-xl border border-white/10 px-3 py-2">
                    Observable critique activity
                    <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="contribution-voting">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Voting</h3>
            <p className="text-sm text-paper/70">Votes: {metric(resolved.voting?.votes_cast)}</p>
            {resolved.voting?.empty ? <p className="text-sm text-paper/55">{resolved.voting.empty}</p> : null}
          </section>

          <section className="space-y-3" data-testid="contribution-verification">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Verification</h3>
            {verificationUnavailable ? (
              <p className="text-sm text-paper/55">{resolved.empty_verification}</p>
            ) : (
              <p className="text-sm text-paper/70">Ledger matched: {metric(resolved.verification?.ledger_matched)}</p>
            )}
          </section>

          <section className="space-y-3" data-testid="contribution-decision">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related Decision Records</h3>
            <p className="text-sm text-paper/70">{resolved.decision?.note || resolved.related_note}</p>
            <p className="text-sm text-paper/70">Decision influence: {metric(resolved.decision?.decision_influence)}</p>
          </section>

          <section className="space-y-3" data-testid="contribution-comparison">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Same-run Comparison</h3>
            <ul className="space-y-2 text-sm">
              {resolved.comparison.map((row) => (
                <li
                  key={row.agent_id}
                  className={`rounded-xl border px-3 py-2 ${row.selected ? "border-brass-500/50 bg-white/5" : "border-white/10"}`}
                >
                  <p>{row.agent_id}</p>
                  <p className="text-xs text-paper/45">Units: {metric(row.units)}</p>
                  <p className="text-xs text-paper/45">Percentage: {percentLabel(row.percentage, resolved.empty_percentage)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-3" data-testid="contribution-timeline">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution Timeline</h3>
            {!resolved.timeline.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_contribution}</p>
            ) : (
              <ol className="relative space-y-3 border-l border-white/10 pl-6">
                {resolved.timeline.map((item) => (
                  <li key={`${item.category}-${item.event_id}`}>
                    <button
                      type="button"
                      className={`w-full rounded-xl border px-3 py-2 text-left text-sm ${
                        selectedEventId === item.event_id ? "border-brass-500/50 bg-white/5" : "border-white/10"
                      }`}
                      onClick={() => onSelectEvent(item.event_id, item.agent_id)}
                    >
                      <p className="text-xs text-paper/45">{timeLabel(item.timestamp)}</p>
                      <p className="text-xs uppercase tracking-[0.12em] text-brass-400">{item.category}</p>
                      <p>{item.title}</p>
                      <p className="text-xs text-paper/45">Event: {metric(item.event_id)}</p>
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="space-y-3" data-testid="contribution-result">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Final Result</h3>
            <p className="text-sm text-paper/70">{result?.status || resolved.empty_result}</p>
            {result?.available && result.href ? (
              <Link href={result.href} className="inline-flex rounded-full border border-white/15 px-3 py-1 text-sm text-brass-400">
                View Final Result
              </Link>
            ) : (
              <p className="text-sm text-paper/55">{resolved.empty_result}</p>
            )}
          </section>

          <section className="space-y-2" data-testid="contribution-limitations">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Privacy / Limitations</h3>
            <p className="text-sm text-paper/70">{resolved.formula}</p>
            {(resolved.limitations || []).map((item) => (
              <p key={item} className="text-sm text-paper/70">
                {item}
              </p>
            ))}
          </section>
        </>
      )}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="contribution-inspector">
        <h3 className="font-serif text-xl text-paper">Event inspector</h3>
        {inspected ? (
          <p className="text-sm text-paper/70">
            {inspected.title} · {metric(inspected.event_id)}
          </p>
        ) : (
          <p className="text-sm text-paper/55">Select a recorded event to inspect observable metadata.</p>
        )}
      </section>

      <section className="space-y-2" data-testid="contribution-related">
        <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related activity</h3>
        <ul className="flex flex-wrap gap-2 text-sm">
          {(resolved.related_links || []).map((link) => (
            <li key={`${link.label}-${link.href}`}>
              <Link href={link.href} className="rounded-full border border-white/15 px-3 py-1 text-brass-400">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
