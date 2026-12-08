"use client";

import Link from "next/link";
import type {
  AgentContributionCard,
  AgentImpactCard,
  AgentResearchTransparencyResponse,
  AgentSpecPayload,
  AgentTransparencyResponse,
  DiscussionItem,
} from "@/lib/api";

const ROLE_LABEL: Record<string, string> = {
  research: "Finds sources",
  domain_expert: "Knows the market",
  proposer: "Suggests options",
  critic: "Attacks weak plans",
  verifier: "Checks claims",
  judge: "Compares options blindly",
  synthesizer: "Writes the recommendation",
  population: "Public reaction sample",
  orchestrator: "Runs the meeting clock",
};

function initials(id: string): string {
  const parts = id.split(/[-_\s]/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part[0]).join("");
  return (letters || id.slice(0, 2)).toUpperCase();
}

function metric(value: number | boolean | null | undefined): string {
  if (value == null) return "Not available";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

export function AgentDossier({
  projectId,
  runId,
  selectedId,
  selected,
  detail,
  detailError,
  talk,
  contribution,
  impact,
  research,
}: {
  projectId: string;
  runId: string;
  selectedId: string;
  selected?: AgentSpecPayload;
  detail: AgentTransparencyResponse | null;
  detailError: string | null;
  talk: DiscussionItem[];
  contribution: AgentContributionCard | null;
  impact: AgentImpactCard | null;
  research: AgentResearchTransparencyResponse | null;
}) {
  const collected = detail?.selected?.collected ?? [];
  const memory = detail?.selected?.memory;
  const comms = detail?.selected?.communications;
  const units = contribution?.contribution_units ?? detail?.selected?.contribution.units;
  const pct = contribution?.contribution_percentage ?? detail?.selected?.contribution.percentage;

  return (
    <div className="max-h-[42rem] space-y-4 overflow-y-auto pr-1" data-testid="live-world-agent-detail">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-neon-cyan to-neon-violet text-sm font-medium text-ink-950">
          {initials(selected?.id || selectedId)}
        </span>
        <div>
          <h3 className="font-display text-2xl leading-tight text-paper">{selected?.id}</h3>
          <p className="text-xs text-paper/55">{ROLE_LABEL[selected?.role || ""] || selected?.role}</p>
        </div>
      </div>
      {detailError ? <p className="text-sm text-clay">{detailError}</p> : null}
      {detail?.selected?.configuration.prompt_status ? (
        <p className="text-xs text-paper/45">Prompt status: {detail.selected.configuration.prompt_status}</p>
      ) : null}

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">Contribution</p>
        <p className="mt-1 text-sm text-paper/80">
          Units {metric(units)}
          {pct == null ? "" : ` · ${pct}% of recorded units`}
        </p>
        {contribution ? (
          <ul className="mt-2 space-y-1 text-xs text-paper/60">
            <li>Meaningful events: {metric(contribution.contribution.activity.meaningful_event_count)}</li>
            <li>Proposals: {metric(contribution.contribution.proposals.count)}</li>
            <li>Critiques: {metric(contribution.contribution.critiques.count)}</li>
            <li>Votes: {metric(contribution.contribution.decision_influence.votes_cast)}</li>
            <li>Evidence refs: {metric(contribution.contribution.evidence.evidence_ref_count)}</li>
            <li>Findings: {metric(contribution.contribution.evidence.finding_count)}</li>
          </ul>
        ) : null}
        {contribution?.score_explanation ? (
          <p className="mt-2 text-xs leading-relaxed text-paper/55">{contribution.score_explanation}</p>
        ) : null}
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">On what basis</p>
        {impact ? (
          <ul className="mt-2 space-y-1 text-xs text-paper/60">
            <li>Findings: {metric(impact.findings.count)}</li>
            <li>Unique evidence ids: {metric(impact.findings.unique_evidence_refs)}</li>
            <li>Linked candidates: {metric(impact.proposals.linked_candidates)}</li>
            <li>Decision influence: {metric(impact.decision.decision_influence)}</li>
            {impact.decision.explanation ? <li>{impact.decision.explanation}</li> : null}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-paper/55">Impact ledger not available yet.</p>
        )}
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">Collected information</p>
        {collected.length ? (
          <ul className="mt-2 space-y-2 text-sm">
            {collected.map((row) => (
              <li key={row.event_id || row.title} className="rounded-xl border border-white/10 bg-black/20 p-3">
                <p className="text-paper">{row.title}</p>
                <p className="mt-1 text-xs text-paper/45">Source: {row.source || "Not available"}</p>
                <p className="text-xs text-paper/45">
                  Evidence refs: {row.evidence_reference_count == null ? "Not available" : row.evidence_reference_count}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-paper/55">No collected items recorded for this agent yet.</p>
        )}
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">Where information came from</p>
        {research?.sources?.length ? (
          <ul className="mt-2 space-y-1 text-xs text-paper/60">
            {research.sources.slice(0, 12).map((row) => (
              <li key={row.source_id}>
                {row.source_kind || row.source_type || "source"} · #{row.source_id.slice(0, 8)} · refs{" "}
                {metric(row.reference_count)}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-paper/55">No research source index for this agent yet.</p>
        )}
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">During the conversation</p>
        {talk.length ? (
          <ol className="mt-2 space-y-2 text-sm">
            {talk.slice(-8).map((item) => (
              <li key={item.event_id} className="rounded-lg border border-white/10 bg-black/20 p-2 text-paper/80">
                <p className="text-[10px] uppercase tracking-[0.12em] text-paper/45">
                  {item.sender_agent_id}
                  {item.receiver_agent_id ? ` → ${item.receiver_agent_id}` : ""}
                </p>
                <p className="mt-1 text-xs leading-relaxed">
                  {item.message || `${item.sender_agent_id} is speaking.`}
                </p>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-sm text-paper/55">No recorded lines for this agent yet.</p>
        )}
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">Memory (counts only)</p>
        <p className="mt-1 text-sm text-paper/70">
          Stored {memory?.stored ?? "Not available"} · Used {memory?.used ?? "Not available"}
        </p>
        <ul className="mt-2 space-y-1 text-xs text-paper/55">
          {(memory?.records ?? []).slice(0, 6).map((row) => (
            <li key={row.memory_id || row.timestamp}>
              #{row.memory_id} · {row.kind} · {row.source_type || row.memory_type || "recorded"}
            </li>
          ))}
        </ul>
      </div>

      <div>
        <p className="text-[10px] uppercase tracking-[0.18em] text-neon-cyan">Who they talked to</p>
        <p className="mt-1 text-sm text-paper/70">
          Sent {comms?.sent ?? 0} · Received {comms?.received ?? 0}
        </p>
      </div>

      <div className="flex flex-wrap gap-3 text-xs">
        <Link
          className="text-neon-cyan hover:underline"
          href={`/workspace/${projectId}/runs/${runId}/agents/detail?agent=${encodeURIComponent(selectedId)}`}
        >
          Agent Detail
        </Link>
        <Link
          className="text-neon-cyan hover:underline"
          href={`/workspace/${projectId}/runs/${runId}/agents/research?agent=${encodeURIComponent(selectedId)}`}
        >
          Research
        </Link>
        <Link
          className="text-neon-cyan hover:underline"
          href={`/workspace/${projectId}/runs/${runId}/agents/evidence?agent=${encodeURIComponent(selectedId)}`}
        >
          Evidence
        </Link>
        <Link
          className="text-neon-cyan hover:underline"
          href={`/workspace/${projectId}/runs/${runId}/agents/contribution?agent=${encodeURIComponent(selectedId)}`}
        >
          Contribution
        </Link>
      </div>
    </div>
  );
}
