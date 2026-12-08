"use client";

import type { AgentContributionCard, AgentContributionResponse } from "@/lib/api";

function metric(value: number | null | undefined): string {
  return value === null || value === undefined ? "Not available for this run" : String(value);
}

function percent(value: number | null): string {
  return value === null ? "Not available for this run" : `${value}%`;
}

function quality(value: number | null): string {
  return value === null ? "Not available for this run" : String(value);
}

export function AgentContributionPanel({
  card,
  pack,
  error,
  loading,
}: {
  card: AgentContributionCard | null;
  pack: AgentContributionResponse | null;
  error?: string | null;
  loading?: boolean;
}) {
  if (loading) {
    return (
      <p className="text-sm text-paper/55" data-testid="contribution-loading">
        Loading contribution…
      </p>
    );
  }
  if (error) {
    return (
      <p className="text-sm text-clay" data-testid="contribution-error">
        {error}
      </p>
    );
  }
  if (!card) {
    return (
      <p className="text-sm text-paper/55" data-testid="contribution-empty">
        No contribution data for this agent.
      </p>
    );
  }

  const c = card.contribution;
  const peers = pack?.agents ?? [];
  const qualityAvailable = Boolean(pack?.summary.quality_scores_available);

  return (
    <section className="space-y-5" data-testid="agent-contribution">
      <h3 className="font-serif text-xl text-paper">Contribution</h3>
      {pack && !pack.terminal ? (
        <p className="text-sm text-brass-400" data-testid="contribution-pending">
          Contribution is still being calculated…
        </p>
      ) : null}
      <p className="text-sm text-paper/60">
        Observed counts from persisted run data. This is not a measure of intelligence.
      </p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Contribution %</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-percent">
            {percent(card.contribution_percentage)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Observed quality score</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-quality">
            {quality(card.observed_quality_score)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Evidence references</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-evidence">
            {metric(c.evidence.evidence_ref_count)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Findings / claims</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-findings">
            {metric(c.evidence.finding_count)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Verified claims</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-verified">
            {metric(c.verification.supported)}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Proposals</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-proposals">
            {c.proposals.count}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Critiques</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-critiques">
            {c.critiques.count}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Decision influence</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-influence">
            {c.decision_influence.proven
              ? `${c.decision_influence.selected_candidate_count} selected candidate(s)`
              : "Not available for this run"}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Messages sent / received</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-comm">
            {c.communication.sent} / {c.communication.received}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Execution</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-exec">
            {c.execution.runs === null ? "Not available for this run" : `${c.execution.runs} runs`}
          </dd>
        </div>
        <div>
          <dt className="text-xs uppercase tracking-[0.14em] text-brass-400">Model calls</dt>
          <dd className="mt-1 text-paper" data-testid="contrib-model">
            {c.model.calls}
          </dd>
        </div>
      </dl>
      <div>
        <h4 className="text-xs uppercase tracking-[0.16em] text-brass-400">Why this score?</h4>
        <p className="mt-2 text-sm text-paper/75" data-testid="contrib-explanation">
          {card.score_explanation}
        </p>
      </div>
      {peers.length > 1 ? (
        <div>
          <h4 className="text-xs uppercase tracking-[0.16em] text-brass-400">Run comparison</h4>
          <table className="mt-2 w-full text-left text-sm text-paper/80" data-testid="contrib-compare">
            <thead>
              <tr className="text-xs uppercase tracking-[0.12em] text-brass-400">
                <th className="py-1 font-normal">Agent</th>
                <th className="py-1 font-normal">Contribution</th>
                <th className="py-1 font-normal">Quality</th>
              </tr>
            </thead>
            <tbody>
              {peers.map((row) => (
                <tr key={row.agent_id} className="border-t border-white/10">
                  <td className="py-1.5">{row.agent_id}</td>
                  <td className="py-1.5">{percent(row.contribution_percentage)}</td>
                  <td className="py-1.5">
                    {qualityAvailable ? quality(row.observed_quality_score) : "N/A"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}
