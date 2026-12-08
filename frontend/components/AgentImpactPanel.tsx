"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, type AgentImpactCard, type AgentImpactResponse } from "@/lib/api";

function countLabel(value: number | null | undefined): string {
  if (value === null || value === undefined) return "Not available for this run.";
  return String(value);
}

export function AgentImpactPanel({
  card,
  pack,
  error,
  loading,
  runId,
  runState,
  liveTick,
  candidatesHref,
  loadImpact = api.getAgentImpact,
}: {
  card: AgentImpactCard | null;
  pack: AgentImpactResponse | null;
  error?: string | null;
  loading?: boolean;
  runId?: string;
  runState?: string;
  liveTick?: number;
  candidatesHref?: string;
  loadImpact?: typeof api.getAgentImpact;
}) {
  const [livePack, setLivePack] = useState<AgentImpactResponse | null>(pack);
  const [liveError, setLiveError] = useState<string | null>(error ?? null);
  const [liveLoading, setLiveLoading] = useState(Boolean(loading));

  useEffect(() => {
    setLivePack(pack);
    setLiveError(error ?? null);
    setLiveLoading(Boolean(loading));
  }, [pack, error, loading]);

  useEffect(() => {
    if (!runId) return;
    void loadImpact(runId)
      .then((row) => {
        setLivePack(row);
        setLiveError(null);
        setLiveLoading(false);
      })
      .catch(() => {
        setLiveError((current) => current ?? "Unable to load impact.");
        setLiveLoading(false);
      });
  }, [runId, runState, liveTick, loadImpact]);

  if (liveLoading) {
    return (
      <p className="text-sm text-paper/55" data-testid="impact-loading">
        Loading impact…
      </p>
    );
  }
  if (liveError) {
    return (
      <p className="text-sm text-clay" data-testid="impact-error">
        {liveError}
      </p>
    );
  }

  const resolved = livePack ?? pack;
  const display = card
    ? (resolved?.agents.find((row) => row.agent_id === card.agent_id) ?? card)
    : null;

  if (!display) {
    return (
      <p className="text-sm text-paper/55" data-testid="impact-empty">
        {resolved && resolved.agents.length === 0
          ? "No agents found for this run."
          : "No impact data for this agent."}
      </p>
    );
  }

  const terminal = resolved?.terminal ?? false;

  return (
    <section className="space-y-6" data-testid="agent-impact">
      <div>
        <h3 className="font-serif text-xl text-paper">Impact</h3>
        {terminal ? (
          <p className="mt-1 text-sm text-sage" data-testid="impact-complete">
            Impact analysis complete
          </p>
        ) : (
          <p className="mt-1 text-sm text-brass-400" data-testid="impact-pending">
            Impact is still being calculated…
          </p>
        )}
        <p className="mt-2 text-sm text-paper/60">
          These metrics represent observed relationships in persisted run data. They are not
          intelligence or performance rankings.
        </p>
      </div>

      <section data-testid="impact-evidence">
        <h4 className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence impact</h4>
        {display.findings.count === 0 ? (
          <p className="mt-2 text-sm text-paper/55">No exploration findings recorded for this agent.</p>
        ) : (
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-paper/50">Findings</dt>
              <dd>{display.findings.count}</dd>
            </div>
            <div>
              <dt className="text-paper/50">Evidence references</dt>
              <dd>
                {display.findings.evidence_ref_count === 0
                  ? "No evidence references recorded for this agent."
                  : display.findings.evidence_ref_count}
              </dd>
            </div>
            <div>
              <dt className="text-paper/50">Unique evidence</dt>
              <dd>{display.findings.unique_evidence_refs}</dd>
            </div>
          </dl>
        )}
        {display.findings.evidence_refs.length ? (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-sage">View evidence IDs</summary>
            <p className="mt-2 text-xs text-paper/60" data-testid="impact-evidence-ids">
              {display.findings.evidence_refs.join(", ")}
            </p>
          </details>
        ) : display.findings.count > 0 && display.findings.evidence_ref_count === 0 ? (
          <p className="mt-2 text-sm text-paper/55">No evidence references recorded for this agent.</p>
        ) : null}
      </section>

      <section data-testid="impact-proposals">
        <h4 className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposal impact</h4>
        {display.proposals.count === 0 ? (
          <p className="mt-2 text-sm text-paper/55">No proposals recorded for this agent.</p>
        ) : (
          <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-paper/50">Proposals</dt>
              <dd>{display.proposals.count}</dd>
            </div>
            <div>
              <dt className="text-paper/50">Linked candidates</dt>
              <dd>{display.proposals.linked_candidates}</dd>
            </div>
          </dl>
        )}
        {candidatesHref && display.proposals.linked_candidates > 0 ? (
          <Link href={candidatesHref} className="mt-2 inline-block text-xs text-sage underline">
            View candidates
          </Link>
        ) : null}
      </section>

      <section data-testid="impact-decision">
        <h4 className="text-xs uppercase tracking-[0.14em] text-brass-400">Decision impact</h4>
        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-paper/50">Linked candidates</dt>
            <dd>{display.decision.linked_candidate_count}</dd>
          </div>
          <div>
            <dt className="text-paper/50">Selected candidates</dt>
            <dd>{countLabel(display.decision.selected_candidate_count)}</dd>
          </div>
        </dl>
        {display.decision.decision_influence ? (
          <p className="mt-2 text-sm text-sage" data-testid="impact-proven">
            ✓ Proven relationship to selected candidate
          </p>
        ) : (
          <p className="mt-2 text-sm text-paper/55" data-testid="impact-unproven">
            No proven decision influence for this agent.
          </p>
        )}
        <p className="mt-1 text-xs text-paper/45">{display.decision.explanation}</p>
      </section>

      <section data-testid="impact-judging">
        <h4 className="text-xs uppercase tracking-[0.14em] text-brass-400">Judging</h4>
        <p className="mt-2 text-sm">
          Votes cast: {display.judging.votes_cast}
        </p>
        <p className="mt-1 text-xs text-paper/50">Votes do not prove authorship or decision influence.</p>
      </section>

      {resolved && resolved.agents.length ? (
        <section data-testid="impact-table">
          <h4 className="text-xs uppercase tracking-[0.14em] text-brass-400">Run relationships</h4>
          <p className="mt-1 text-xs text-paper/45">
            These metrics represent observed relationships in persisted run data. They are not
            intelligence or performance rankings.
          </p>
          <table className="mt-3 w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-paper/45">
                <th className="font-normal">Agent</th>
                <th className="font-normal text-right">Findings</th>
                <th className="font-normal text-right">Evidence</th>
                <th className="font-normal text-right">Proposals</th>
                <th className="font-normal text-right">Candidates</th>
                <th className="font-normal text-right">Selected</th>
              </tr>
            </thead>
            <tbody>
              {resolved.agents.map((row) => (
                <tr key={row.agent_id}>
                  <td className="py-1">{row.agent_id}</td>
                  <td className="py-1 text-right">{row.findings.count}</td>
                  <td className="py-1 text-right">{row.findings.unique_evidence_refs}</td>
                  <td className="py-1 text-right">{row.proposals.count}</td>
                  <td className="py-1 text-right">{row.proposals.linked_candidates}</td>
                  <td className="py-1 text-right">
                    {row.decision.selected_candidate_count === null
                      ? "—"
                      : row.decision.selected_candidate_count}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}
    </section>
  );
}
