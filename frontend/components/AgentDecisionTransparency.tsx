"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, type AgentDecisionTransparencyResponse, type DecisionComparisonRow } from "@/lib/api";
import type { ConnectionStatus } from "@/lib/observatory";
import { buildObservabilityViewUrl, type ObservabilityViewState } from "@/lib/observabilityView";

function metric(value: number | boolean | string | null | undefined): string {
  if (value === null || value === undefined || value === "") return "Not available for this run";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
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
  if (raw.includes("candidate not found")) return "Candidate not found.";
  if (raw.includes("event not found")) return "Event not found for this agent.";
  return message || "Unable to load agent decision.";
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

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function columnAvailable(rows: DecisionComparisonRow[], key: keyof DecisionComparisonRow): boolean {
  return rows.some((row) => row[key] !== null && row[key] !== undefined);
}

export function AgentDecisionTransparency({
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
  loadDecision,
}: {
  projectId: string;
  runId: string;
  data: AgentDecisionTransparencyResponse | null;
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
  onSelectCandidate: (candidateId: string | null, agentId?: string | null) => void;
  onRetry: () => void;
  onResetView?: () => void;
  onClearSelection?: () => void;
  loadDecision?: typeof api.getAgentDecisionTransparency;
}) {
  const [liveData, setLiveData] = useState(data);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [manualUrl, setManualUrl] = useState<string | null>(null);
  const seen = useRef<number | null>(null);

  useEffect(() => {
    setLiveData(data);
  }, [data]);

  useEffect(() => {
    if (!projectId || !runId || !loadDecision) return;
    void loadDecision(projectId, runId, {
      agent_id: selectedAgentId || undefined,
      event_id: selectedEventId || undefined,
      candidate_id: selectedCandidateId || undefined,
    })
      .then(setLiveData)
      .catch(() => undefined);
  }, [projectId, runId, selectedAgentId, selectedEventId, selectedCandidateId, liveTick, loadDecision]);

  const resolved = liveData ?? data;
  const total = resolved?.timeline.length ?? 0;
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
          view: "decision",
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
      <p className="text-sm text-paper/55" data-testid="decision-loading">
        Loading agent decision…
      </p>
    );
  }
  if (error) {
    return (
      <div className="space-y-3" data-testid="decision-error">
        <p className="text-sm text-clay">{mapError(error)}</p>
        <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" onClick={onRetry}>
          Retry
        </button>
      </div>
    );
  }
  if (!resolved) {
    return (
      <p className="text-sm text-paper/55" data-testid="decision-empty">
        Select an agent to inspect decision participation.
      </p>
    );
  }

  const run = resolved.run;
  const liveBanner = connectionCopy(connection, resolved.live, run.terminal);
  const overview = asRecord(resolved.overview);
  const contribution = asRecord(resolved.contribution);
  const impact = asRecord(resolved.impact);
  const candidate = asRecord(resolved.selected_candidate);
  const comparison = resolved.comparison;
  const showProposals = columnAvailable(comparison, "proposal_count");
  const showCritiques = columnAvailable(comparison, "critique_count");
  const showVotes = columnAvailable(comparison, "votes_cast");
  const showContrib = columnAvailable(comparison, "contribution_units") || columnAvailable(comparison, "contribution_percentage");
  const showImpact = comparison.some((row) => row.decision_influence !== null && row.decision_influence !== undefined);
  const crumbs = [
    { label: "Project", href: `/workspace/${projectId}/observability` },
    { label: "Run", href: `/workspace/${projectId}/runs/${runId}/analytics` },
    {
      label: "Agent",
      href: selectedAgentId
        ? `/workspace/${projectId}/runs/${runId}/agents/profile?agent=${encodeURIComponent(selectedAgentId)}`
        : `/workspace/${projectId}/runs/${runId}/agents`,
    },
    {
      label: "Decision",
      href: buildObservabilityViewUrl(projectId, { view: "decision", run: runId, agent: selectedAgentId }),
    },
  ];

  return (
    <div className="space-y-8" data-testid="decision-workspace">
      <header className="space-y-3">
        <h2 className="font-serif text-3xl text-paper">Agent Decision</h2>
        <p className="text-sm text-paper/70">Run: {run.run_id}</p>
        <p className="text-sm text-paper/70">State: {run.state}</p>
        {liveBanner ? (
          <p className="text-sm text-paper/70" data-testid="decision-live">
            {liveBanner}
          </p>
        ) : null}
        <p className="max-w-3xl text-sm text-paper/70">{resolved.note}</p>
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_note}</p> : null}
        {resolved.live ? <p className="text-sm text-paper/70">{resolved.live_records_note}</p> : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Share View" onClick={() => {
            void copyText(shareHref).then((ok) => {
              if (ok) {
                setShareStatus("View link copied");
                setManualUrl(null);
              } else {
                setShareStatus("Unable to copy view link");
                setManualUrl(shareHref);
              }
            });
          }}>
            Share View
          </button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Reset View" onClick={() => onResetView?.()}>
            Reset View
          </button>
          <button type="button" className="rounded-full border border-white/15 px-3 py-1 text-sm" aria-label="Clear Selection" onClick={() => onClearSelection?.()}>
            Clear Selection
          </button>
        </div>
        {shareStatus ? (
          <p className="text-sm text-paper/70" role="status" data-testid="decision-share-status">
            {shareStatus}
          </p>
        ) : null}
        {manualUrl ? (
          <label className="block text-sm text-paper/70">
            Copy URL manually
            <textarea aria-label="Copy URL manually" className="mt-1 w-full rounded-md border border-white/15 bg-ink-900 p-2 text-xs" readOnly value={manualUrl} data-testid="decision-manual-url" />
          </label>
        ) : null}
      </header>

      <nav className="flex flex-wrap items-center gap-2 text-sm" data-testid="decision-breadcrumbs" aria-label="Decision">
        {crumbs.map((crumb, index) => (
          <span key={crumb.href} className="flex items-center gap-2">
            {index > 0 ? <span className="text-paper/35">→</span> : null}
            <Link href={crumb.href} className="text-brass-400 hover:text-paper">
              {crumb.label}
            </Link>
          </span>
        ))}
      </nav>

      {resolved.agents.length ? (
        <section className="space-y-2" data-testid="decision-agents">
          <h3 className="font-serif text-xl text-paper">Agents</h3>
          <div className="flex flex-wrap gap-2">
            {resolved.agents.map((agent) => (
              <button
                key={agent.agent_id}
                type="button"
                className={`rounded-full border px-3 py-1 text-sm ${selectedAgentId === agent.agent_id ? "border-brass-500 text-paper" : "border-white/15 text-paper/70"}`}
                onClick={() => onSelectAgent(agent.agent_id)}
              >
                {agent.agent_id}
                {agent.role ? ` · ${agent.role}` : ""}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <p className="text-sm text-paper/55">{resolved.empty_agents}</p>
      )}

      {!selectedAgentId ? (
        <p className="text-sm text-paper/70" data-testid="decision-select">
          {resolved.empty_state || resolved.empty_select}
        </p>
      ) : (
        <>
          <section className="rounded-xl border border-white/10 p-4 space-y-3" data-testid="decision-summary">
            <h3 className="font-serif text-xl text-paper">Decision participation</h3>
            <p className="text-sm text-paper/70">{resolved.participation_note}</p>
            {resolved.empty_activity_state ? <p className="text-sm text-paper/70">{resolved.empty_activity_state}</p> : null}
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-paper/45">Proposals</dt>
                <dd>{metric(overview.proposal_count as number | null)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Critiques</dt>
                <dd>{metric(overview.critique_count as number | null)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Votes</dt>
                <dd>{metric(overview.votes_cast as number | null)}</dd>
              </div>
              <div>
                <dt className="text-paper/45">Decision influence</dt>
                <dd data-testid="decision-influence">{metric((overview.decision_influence_label as string | null) ?? (overview.decision_influence as boolean | null))}</dd>
              </div>
            </dl>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-contribution">
            <h3 className="font-serif text-xl text-paper">Observable contribution</h3>
            <p className="text-sm text-paper/70">Units: {metric(contribution.contribution_units as number | null)}</p>
            <p className="text-sm text-paper/70">Percentage: {metric(contribution.contribution_percentage as number | null)}</p>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-impact">
            <h3 className="font-serif text-xl text-paper">Observable impact</h3>
            <p className="text-sm text-paper/70">Decision influence: {metric((impact.decision_influence_label as string | null) ?? (impact.decision_influence as boolean | null))}</p>
            <p className="text-sm text-paper/70">{typeof impact.explanation === "string" ? impact.explanation : ""}</p>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-proposals">
            <h3 className="font-serif text-xl text-paper">Proposals</h3>
            {resolved.empty_proposals_state ? <p className="text-sm text-paper/70">{resolved.empty_proposals_state}</p> : null}
            <ul className="space-y-2 text-sm">
              {resolved.proposals.map((row) => {
                const item = asRecord(row);
                const eventId = String(item.event_id || "");
                const candId = item.candidate_id ? String(item.candidate_id) : null;
                return (
                  <li key={eventId}>
                    <button type="button" className="text-brass-400" onClick={() => onSelectEvent(eventId, selectedAgentId)}>
                      {eventId}
                    </button>
                    {candId ? (
                      <button type="button" className="ml-3 text-brass-400" onClick={() => onSelectCandidate(candId, selectedAgentId)}>
                        {candId}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-critiques">
            <h3 className="font-serif text-xl text-paper">Observable critique activity</h3>
            {resolved.empty_critiques_state ? <p className="text-sm text-paper/70">{resolved.empty_critiques_state}</p> : null}
            <ul className="space-y-2 text-sm">
              {resolved.critiques.map((row) => {
                const item = asRecord(row);
                const eventId = String(item.event_id || "");
                return (
                  <li key={eventId}>
                    <button type="button" className="text-brass-400" onClick={() => onSelectEvent(eventId, selectedAgentId)}>
                      {eventId}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-votes">
            <h3 className="font-serif text-xl text-paper">Voting</h3>
            <p className="text-sm text-paper/70">{resolved.judge_note}</p>
            {resolved.empty_votes_state ? <p className="text-sm text-paper/70">{resolved.empty_votes_state}</p> : null}
            <ul className="space-y-2 text-sm">
              {resolved.votes.map((row) => {
                const item = asRecord(row);
                return <li key={String(item.vote_id)}>{String(item.vote_id)}</li>;
              })}
            </ul>
          </section>

          <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-timeline">
            <h3 className="font-serif text-xl text-paper">Decision timeline</h3>
            <ul className="space-y-2 text-sm">
              {resolved.timeline.map((row) => {
                const item = asRecord(row);
                const eventId = item.event_id ? String(item.event_id) : "";
                return (
                  <li key={`${item.category}-${eventId}`}>
                    <span>{String(item.category || item.event_type)}</span>
                    {eventId ? (
                      <button type="button" className="ml-3 text-brass-400" onClick={() => onSelectEvent(eventId, selectedAgentId)}>
                        {eventId}
                      </button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>

          {resolved.selected_event ? (
            <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-event">
              <h3 className="font-serif text-xl text-paper">Selected event</h3>
              <p className="text-sm text-paper/70">Event ID: {String(resolved.selected_event.event_id || "")}</p>
              <p className="text-sm text-paper/55">{resolved.event_note}</p>
            </section>
          ) : null}

          {resolved.selected_candidate ? (
            <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-candidate">
              <h3 className="font-serif text-xl text-paper">Candidate</h3>
              <p className="text-sm text-paper/70">Candidate ID: {String(candidate.candidate_id || "")}</p>
              <p className="text-sm text-paper/70">Status: {metric(candidate.status as string | null)}</p>
              <p className="text-sm text-paper/55">{resolved.event_note}</p>
            </section>
          ) : null}
        </>
      )}

      <section className="space-y-3" data-testid="decision-comparison">
        <h3 className="font-serif text-xl text-paper">Agent comparison</h3>
        <p className="text-sm text-paper/70">{resolved.comparison_note}</p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="text-paper/45">
                <th className="py-2 pr-4">Agent</th>
                {showProposals ? <th className="py-2 pr-4">Proposals</th> : null}
                {showCritiques ? <th className="py-2 pr-4">Critiques</th> : null}
                {showVotes ? <th className="py-2 pr-4">Votes</th> : null}
                {showContrib ? <th className="py-2 pr-4">Contribution</th> : null}
                {showImpact ? <th className="py-2 pr-4">Impact</th> : null}
              </tr>
            </thead>
            <tbody>
              {comparison.map((row) => {
                const selected = row.agent_id === selectedAgentId;
                return (
                  <tr key={row.agent_id} className={selected ? "border-l-2 border-brass-500 bg-white/5" : "border-t border-white/10"} data-selected={selected ? "true" : "false"}>
                    <td className="py-2 pr-4">
                      <button type="button" className="text-left text-brass-400" onClick={() => onSelectAgent(row.agent_id)}>
                        {row.agent_id}
                      </button>
                    </td>
                    {showProposals ? <td className="py-2 pr-4">{metric(row.proposal_count)}</td> : null}
                    {showCritiques ? <td className="py-2 pr-4">{metric(row.critique_count)}</td> : null}
                    {showVotes ? <td className="py-2 pr-4">{metric(row.votes_cast)}</td> : null}
                    {showContrib ? <td className="py-2 pr-4">{metric(row.contribution_units)}</td> : null}
                    {showImpact ? <td className="py-2 pr-4">{metric(row.decision_influence)}</td> : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 p-4 space-y-2" data-testid="decision-result">
        <h3 className="font-serif text-xl text-paper">Final run result</h3>
        <p className="text-sm text-paper/70">{resolved.final_result?.status || resolved.empty_result}</p>
        <p className="text-sm text-paper/70">{resolved.result_note}</p>
        {resolved.final_result?.href ? (
          <Link href={resolved.final_result.href} className="text-sm text-brass-400">
            Final Run Result
          </Link>
        ) : null}
      </section>

      {(resolved.related_links || []).length ? (
        <nav className="flex flex-wrap gap-3 text-sm" data-testid="decision-links">
          {resolved.related_links.map((link) => (
            <Link key={`${link.label}-${link.href}`} href={link.href} className="text-brass-400">
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
