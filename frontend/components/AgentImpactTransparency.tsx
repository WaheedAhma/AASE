"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentImpactTransparencyResponse } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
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
  if (raw.includes("candidate not found")) return "Candidate not found.";
  return message || "Unable to load agent impact.";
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

export function AgentImpactTransparency({
  projectId,
  runId,
  data,
  error,
  loading,
  connection,
  liveTick,
  selectedAgentId,
  selectedEventId,
  selectedCandidateId,
  viewState,
  origin,
  onSelectAgent,
  onSelectEvent,
  onSelectCandidate,
  onRetry,
  onResetView,
  onClearSelection,
  loadImpact,
}: {
  projectId: string;
  runId: string;
  data: AgentImpactTransparencyResponse | null;
  error?: string | null;
  loading?: boolean;
  connection?: ConnectionStatus;
  liveTick?: number;
  selectedAgentId?: string;
  selectedEventId?: string;
  selectedCandidateId?: string;
  viewState?: ObservabilityViewState;
  origin?: string;
  onSelectAgent: (agentId: string) => void;
  onSelectEvent: (eventId: string | null, agentId?: string | null) => void;
  onSelectCandidate?: (candidateId: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadImpact?: typeof api.getAgentImpactTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadImpact) return;
    void loadImpact(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      candidate_id: selectedCandidateId || undefined,
      from: viewState?.from,
      to: viewState?.to,
      limit: viewState?.limit,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, selectedCandidateId, liveTick, loadImpact, viewState?.from, viewState?.to, viewState?.limit]);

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
          view: "impact",
          run: runId,
          agent: selectedAgentId,
          event: selectedEventId,
          candidate: selectedCandidateId,
        },
        origin ?? (typeof window !== "undefined" ? window.location.origin : undefined),
      ),
    [origin, projectId, runId, selectedAgentId, selectedCandidateId, selectedEventId, viewState],
  );

  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="impact-transparency-loading">
        Loading agent impact…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="impact-transparency-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="impact-transparency-empty">
        Select an agent to inspect impact and decision influence.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const selected = resolved.selected_agent || resolved.agents.find((row) => row.agent_id === selectedAgentId) || null;
  const impact = resolved.observable_impact;
  const influence = resolved.decision_influence;
  const inspected =
    resolved.selected_event || resolved.timeline.find((row) => row.event_id === selectedEventId) || null;
  const result = resolved.final_result;

  return (
    <div className="space-y-8" data-testid="impact-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Impact & Decision Influence</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {selected ? <p className="text-sm text-paper/70">Agent: {selected.agent_id}</p> : null}
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="impact-live">
            {liveBanner}
          </p>
        ) : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        <p className="text-sm text-paper/70">{resolved.privacy_note}</p>
        <p className="text-sm text-paper/70">{resolved.evidence_note}</p>
        <p className="text-sm text-paper/70">{resolved.memory_note}</p>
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
          <p className="text-sm text-paper/70" role="status" data-testid="impact-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="impact-manual-url" />
          </label>
        ) : null}
      </header>

      <section className="space-y-3" data-testid="impact-agents">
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
                <p className="text-xs text-paper/45">Findings: {metric(agent.findings_count)}</p>
                <p className="text-xs text-paper/45">Influence: {metric(agent.decision_influence)}</p>
              </button>
            ))}
          </div>
        )}
      </section>

      {!selectedAgentId ? (
        <p className="text-sm text-paper/55" data-testid="impact-select-agent">
          {resolved.empty_select || "Select an agent to inspect impact and decision influence."}
        </p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="impact-observable">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Findings</p>
              <p className="text-lg">{metric(impact?.findings_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposals</p>
              <p className="text-lg">{metric(impact?.proposal_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Critiques</p>
              <p className="text-lg">{metric(impact?.critique_count)}</p>
            </div>
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-[0.14em] text-brass-400">Related decision records</p>
              <p className="text-lg">{metric(impact?.linked_candidate_count)}</p>
            </div>
          </section>

          <section className="space-y-3" data-testid="impact-influence">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Decision Influence</h3>
            <p className="text-lg">{influence?.decision_influence_label || "Not available for this run"}</p>
            <p className="text-sm text-paper/70">{influence?.note || resolved.influence_note}</p>
            {influence?.empty ? <p className="text-sm text-paper/55">{influence.empty}</p> : null}
          </section>

          <section className="space-y-3" data-testid="impact-contribution">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution Relationship</h3>
            <p className="text-sm text-paper/70">{resolved.contribution?.note}</p>
            <p className="text-sm text-paper/70">Units: {metric(resolved.contribution?.contribution_units)}</p>
            <p className="text-sm text-paper/70">
              Percentage: {resolved.contribution?.contribution_percentage == null ? resolved.contribution?.percentage_note || resolved.empty_percentage : `${resolved.contribution.contribution_percentage}%`}
            </p>
          </section>

          <section className="space-y-3" data-testid="impact-evidence">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence / Research Relationship</h3>
            <p className="text-sm text-paper/70">{resolved.evidence?.note}</p>
            <p className="text-sm text-paper/70">Evidence references: {metric(resolved.evidence?.evidence_ref_count)}</p>
            <p className="text-sm text-paper/70">Research activity: {metric(resolved.research?.research_activity_count)}</p>
            <p className="text-sm text-paper/70">{resolved.memory?.note}</p>
            <p className="text-sm text-paper/70">Memory records: {metric(resolved.memory?.memory_count)}</p>
          </section>

          <section className="space-y-3" data-testid="impact-proposals">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposals & Critiques</h3>
            {!resolved.proposals.length && !resolved.critiques.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_impact}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {resolved.proposals.map((item) => (
                  <li key={item.event_id} className="rounded-xl border border-white/10 px-3 py-2">
                    <button type="button" onClick={() => item.candidate_id && onSelectCandidate?.(item.candidate_id)}>
                      Observable proposal activity
                    </button>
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

          <section className="space-y-3" data-testid="impact-voting">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Voting Information</h3>
            <p className="text-sm text-paper/70">Votes: {metric(resolved.voting?.votes_cast)}</p>
            {resolved.voting?.empty ? <p className="text-sm text-paper/55">{resolved.voting.empty}</p> : null}
          </section>

          <section className="space-y-3" data-testid="impact-related">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Related Observable Records</h3>
            <p className="text-sm text-paper/70">{resolved.related_note}</p>
            {!resolved.communications.length ? null : (
              <ul className="space-y-2 text-sm" data-testid="impact-communications">
                {resolved.communications.map((item) => (
                  <li key={item.communication_id || item.related_event_id} className="rounded-xl border border-white/10 px-3 py-2">
                    {item.sender_agent_id} → {item.receiver_agent_id}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3" data-testid="impact-timeline">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Impact / Decision Timeline</h3>
            {!resolved.timeline.length ? (
              <p className="text-sm text-paper/55">{resolved.empty_impact}</p>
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
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="space-y-3" data-testid="impact-comparison">
            <h3 className="text-xs uppercase tracking-[0.14em] text-brass-400">Same-run Comparison</h3>
            <ul className="space-y-2 text-sm">
              {resolved.comparison.map((row) => (
                <li key={row.agent_id} className={`rounded-xl border px-3 py-2 ${row.selected ? "border-brass-500/50 bg-white/5" : "border-white/10"}`}>
                  <p>{row.agent_id}</p>
                  <p className="text-xs text-paper/45">Findings: {metric(row.findings_count)}</p>
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-3" data-testid="impact-result">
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
        </>
      )}

      <section className="space-y-2 rounded-2xl border border-white/10 p-4" data-testid="impact-inspector">
        <h3 className="font-serif text-xl text-paper">Event inspector</h3>
        {inspected ? (
          <p className="text-sm text-paper/70">
            {inspected.title} · {metric(inspected.event_id)}
          </p>
        ) : (
          <p className="text-sm text-paper/55">Select a recorded event to inspect observable metadata.</p>
        )}
        {resolved.selected_candidate ? (
          <p className="text-sm text-paper/70" data-testid="impact-selected-candidate">
            Candidate: {resolved.selected_candidate.candidate_id}
          </p>
        ) : null}
      </section>

      <section className="space-y-2" data-testid="impact-links">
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
