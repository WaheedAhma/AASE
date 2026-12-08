"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api,
  type AgentContributionCard,
  type AgentImpactCard,
  type AgentResearchTransparencyResponse,
  type AgentSpecPayload,
  type AgentTransparencyResponse,
  type BranchCard,
  type ConsistencyBreakdown,
  type DecisionPack,
  type DiscussionItem,
  type DiscussionResponse,
  type EvidenceSource,
  type ProjectSourceRow,
} from "@/lib/api";
import { mergeDiscussionItems, observatoryToDiscussionItem } from "@/lib/discussion";
import { liveStateCopy } from "@/lib/observabilityNav";
import { isLiveRunState, sortedFeed, type ConnectionStatus } from "@/lib/observatory";
import { useAgentObservatory } from "@/lib/useAgentObservatory";
import { WorldPipeline, pipelineStepFromState, ROLE_SHORT } from "@/components/WorldPipeline";
import { WorldHero } from "@/components/WorldHero";
import { AgentDossier } from "@/components/AgentDossier";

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

function clock(value: string | null | undefined): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleTimeString();
}

function liveBanner(connection: ConnectionStatus, live: boolean, terminal: boolean): string | null {
  return liveStateCopy(connection, live, terminal);
}

const FAMILY: Record<string, string> = {
  launch_now: "Full launch now — sell widely this year.",
  staged_launch: "Launch in stages — start small, then expand.",
  price_change: "Launch with a different price plan.",
  partnership: "Enter with a partner instead of selling everything yourself.",
  delay_and_learn: "Wait, gather proof, then decide.",
  do_not_launch: "Do not launch this product in this market this year.",
  hybrid_controlled_beta: "Small controlled test — not a full launch.",
  regional_pilot: "Try one region or city first.",
  enterprise_only: "Sell only to larger companies at first.",
  self_serve_plg: "Let customers sign up themselves, with light sales.",
  reseller_channel: "Sell through resellers.",
  wait_for_regulator: "Wait until the regulatory path is clearer.",
  cost_plus_pricing: "Price from your costs plus a margin.",
};

function icsDisplay(ics: ConsistencyBreakdown | null): { value: string; hint: string } {
  if (!ics) {
    return {
      value: "—",
      hint: "Awaiting decision pack. This is internal consistency, not a real-world success rate.",
    };
  }
  const composite = ics.composite;
  const value =
    composite == null
      ? "—"
      : Number.isFinite(composite)
        ? composite.toFixed(2)
        : "—";
  return {
    value,
    hint: ics.explainer || "Internal consistency inside this run, not a real-world probability.",
  };
}

function initials(id: string): string {
  const parts = id.split(/[-_\s]/).filter(Boolean);
  const letters = parts.slice(0, 2).map((part) => part[0]).join("");
  return (letters || id.slice(0, 2)).toUpperCase();
}

export function LiveAgentWorld({
  projectId,
  runId,
  question,
  pack,
}: {
  projectId: string;
  runId: string;
  question?: string | null;
  pack?: DecisionPack | null;
}) {
  const stream = useAgentObservatory(runId);
  const liveTick = stream.events.size;
  const [agents, setAgents] = useState<AgentSpecPayload[]>([]);
  const [discussion, setDiscussion] = useState<DiscussionResponse | null>(null);
  const [turns, setTurns] = useState<DiscussionItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AgentTransparencyResponse | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [evidenceSources, setEvidenceSources] = useState<EvidenceSource[]>([]);
  const [projectSources, setProjectSources] = useState<ProjectSourceRow[]>([]);
  const [branches, setBranches] = useState<BranchCard[]>([]);
  const [ics, setIcs] = useState<ConsistencyBreakdown | null>(null);
  const [localPack, setLocalPack] = useState<DecisionPack | null>(null);
  const [contribution, setContribution] = useState<AgentContributionCard | null>(null);
  const [impact, setImpact] = useState<AgentImpactCard | null>(null);
  const [research, setResearch] = useState<AgentResearchTransparencyResponse | null>(null);

  const loadRoster = useCallback(() => {
    void api
      .getAgents(runId)
      .then((row) => setAgents(row.agents))
      .catch(() => undefined);
  }, [runId]);

  const loadTalk = useCallback(() => {
    void api
      .getDiscussion(runId)
      .then(setDiscussion)
      .catch(() => undefined);
    void api
      .getConversation(runId)
      .then((row) => {
        setTurns(
          row.turns.map((turn, index) => ({
            event_id: `turn-${turn.speaker_id}-${index}`,
            run_id: runId,
            timestamp: null,
            type: turn.kind === "consensus" ? "consensus" : "conversation",
            stage: "meeting",
            sender_agent_id: turn.speaker_id,
            sender_role: turn.speaker_role,
            receiver_agent_id: null,
            receiver_role: null,
            message: turn.text,
            round: turn.round,
            related_event_id: null,
            addressed_to: turn.addressed_to ?? "all_agents",
            message_type: null,
          })),
        );
      })
      .catch(() => undefined);
  }, [runId]);

  const loadWorld = useCallback(() => {
    void api
      .getEvidence(runId)
      .then((row) => setEvidenceSources(row.sources ?? []))
      .catch(() => undefined);
    void api
      .listProjectSources(projectId)
      .then(setProjectSources)
      .catch(() => undefined);
    void api
      .getBranches(runId)
      .then((row) => {
        setBranches(row.branches ?? []);
      })
      .catch(() => undefined);
    void api
      .getResult(runId)
      .then((row) => {
        setLocalPack(row);
        if (row.internal_consistency) setIcs(row.internal_consistency);
      })
      .catch(() => undefined);
  }, [projectId, runId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void Promise.all([
      api.getAgents(runId).then((row) => {
        if (!cancelled) setAgents(row.agents);
      }),
      api.getDiscussion(runId).then((row) => {
        if (!cancelled) setDiscussion(row);
      }),
      api.getConversation(runId).then((row) => {
        if (!cancelled) {
          setTurns(
            row.turns.map((turn, index) => ({
              event_id: `turn-${turn.speaker_id}-${index}`,
              run_id: runId,
              timestamp: null,
              type: turn.kind === "consensus" ? "consensus" : "conversation",
              stage: "meeting",
              sender_agent_id: turn.speaker_id,
              sender_role: turn.speaker_role,
              receiver_agent_id: null,
              receiver_role: null,
              message: turn.text,
              round: turn.round,
              related_event_id: null,
              addressed_to: turn.addressed_to ?? "all_agents",
              message_type: null,
            })),
          );
        }
      }),
      api
        .getEvidence(runId)
        .then((row) => {
          if (!cancelled) setEvidenceSources(row.sources ?? []);
        })
        .catch(() => undefined),
      api
        .listProjectSources(projectId)
        .then((rows) => {
          if (!cancelled) setProjectSources(rows);
        })
        .catch(() => undefined),
      api
        .getBranches(runId)
        .then((row) => {
          if (!cancelled) {
            setBranches(row.branches ?? []);
          }
        })
        .catch(() => undefined),
      api
        .getResult(runId)
        .then((row) => {
          if (!cancelled) {
            setLocalPack(row);
            if (row.internal_consistency) setIcs(row.internal_consistency);
          }
        })
        .catch(() => undefined),
    ])
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, runId]);

  useEffect(() => {
    if (liveTick === 0) return;
    loadRoster();
    loadTalk();
    loadWorld();
  }, [liveTick, loadRoster, loadTalk, loadWorld]);

  useEffect(() => {
    if (!stream.runState) return;
    loadRoster();
    loadTalk();
    loadWorld();
  }, [stream.runState, loadRoster, loadTalk, loadWorld]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError(null);
      setContribution(null);
      setImpact(null);
      setResearch(null);
      return;
    }
    setDetailError(null);
    void api
      .getAgentTransparency(projectId, runId, { agent_id: selectedId })
      .then(setDetail)
      .catch((err: unknown) => {
        setDetail(null);
        setDetailError(err instanceof Error ? err.message : "Unable to load this agent.");
      });
    void api
      .getAgentContributionForAgent(runId, selectedId)
      .then((row) => setContribution(row.agent))
      .catch(() => setContribution(null));
    void api
      .getAgentImpactForAgent(runId, selectedId)
      .then((row) => setImpact(row.agent))
      .catch(() => setImpact(null));
    void api
      .getAgentResearchTransparency(projectId, runId, { agent_id: selectedId })
      .then(setResearch)
      .catch(() => setResearch(null));
  }, [projectId, runId, selectedId, liveTick]);

  const liveItems = useMemo(
    () =>
      sortedFeed(stream.events)
        .map(observatoryToDiscussionItem)
        .filter((item): item is DiscussionItem => Boolean(item)),
    [stream.events],
  );

  const feed = useMemo(() => {
    const persisted = [...(discussion?.items ?? []), ...turns];
    return mergeDiscussionItems(persisted, liveItems);
  }, [discussion?.items, liveItems, turns]);

  const agentTalk = useMemo(() => {
    if (!selectedId) return [];
    return feed.filter(
      (item) => item.sender_agent_id === selectedId || item.receiver_agent_id === selectedId,
    );
  }, [feed, selectedId]);

  const speakingNow = useMemo(() => {
    const lastLive = [...sortedFeed(stream.events)].reverse().find((item) => item.agentId);
    if (lastLive?.agentId) return lastLive.agentId;
    const lastTalk = [...feed].reverse().find((item) => item.sender_agent_id);
    return lastTalk?.sender_agent_id ?? null;
  }, [stream.events, feed]);

  const exchanges = useMemo(() => {
    const directed = feed
      .filter(
        (item) =>
          item.sender_agent_id &&
          item.receiver_agent_id &&
          item.sender_agent_id !== item.receiver_agent_id,
      )
      .slice(-8)
      .map((item) => ({ from: item.sender_agent_id as string, to: item.receiver_agent_id as string }));
    const speaker = speakingNow;
    if (!speaker || !agents.length) return directed;
    const idx = agents.findIndex((agent) => agent.id === speaker);
    if (idx < 0) return directed;
    const fan = [];
    for (let step = 1; step <= Math.min(6, agents.length - 1); step += 1) {
      const other = agents[(idx + step) % agents.length];
      if (other.id !== speaker) fan.push({ from: speaker, to: other.id });
    }
    return [...directed, ...fan];
  }, [feed, speakingNow, agents]);

  const live = isLiveRunState(stream.runState);
  const terminal = Boolean(stream.runState && !live);
  const banner = liveBanner(stream.connection, live, terminal);
  const step = pipelineStepFromState(stream.runState);
  const selected = agents.find((agent) => agent.id === selectedId);
  const resolvedPack = pack ?? localPack;
  const gauge = icsDisplay(resolvedPack?.internal_consistency ?? ics);
  const recommendedPath = resolvedPack
    ? FAMILY[resolvedPack.recommendation] ?? resolvedPack.recommendation
    : undefined;

  const evidenceLabels = useMemo(() => {
    const fromEvidence = evidenceSources
      .map((row) => row.title || row.uri)
      .filter((row): row is string => Boolean(row));
    const fromProject = projectSources
      .map((row) => row.filename || row.uri)
      .filter((row): row is string => Boolean(row));
    return [...fromProject, ...fromEvidence].slice(0, 8);
  }, [evidenceSources, projectSources]);

  const conceptLabels = useMemo(() => {
    const labels = agents.map((agent) => ROLE_SHORT[agent.role] || agent.role);
    return [...new Set(labels)].slice(0, 8);
  }, [agents]);

  function toggleAgent(id: string) {
    setSelectedId((current) => (current === id ? null : id));
  }

  return (
    <section className="space-y-6" data-testid="live-agent-world">
      <WorldHero
        compact
        subtitle="Watch the society form, argue, and collect evidence. Click a persona for sources and counts — never private reasoning."
      />
      <div className="world-glass w-full rounded-[1.75rem] px-4 py-4 sm:px-6 sm:py-5">
        <p className="text-[10px] uppercase tracking-[0.22em] text-neon-cyan/80">
          What do you want to understand, decide, or simulate?
        </p>
        <p className="mt-2 font-display text-2xl leading-snug text-paper" data-testid="live-world-question">
          {question || "The question for this run."}
        </p>
        {banner ? (
          <p className="mt-2 text-sm text-paper/70" data-testid="live-world-live" role="status">
            {banner}
          </p>
        ) : null}
      </div>

      <WorldPipeline
        step={step}
        evidenceLabels={evidenceLabels}
        conceptLabels={conceptLabels}
        agents={agents}
        speakingNow={speakingNow}
        selectedId={selectedId}
        onSelectAgent={toggleAgent}
        branchNames={branches.map((row) => row.name)}
        exchanges={exchanges}
        icsValue={gauge.value}
        icsHint={gauge.hint}
        recommendedPath={recommendedPath}
      />

      <div className="grid gap-5 lg:grid-cols-12 lg:items-stretch">
        <div className="flex min-h-[22rem] flex-col world-glass rounded-[1.75rem] p-5 sm:p-6 lg:col-span-8">
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-display text-2xl text-paper sm:text-3xl">Live conversation</h2>
              <p className="mt-1 text-xs text-paper/45">
                Recorded agent messages only. Private reasoning stays hidden.
              </p>
            </div>
          </div>
          {!feed.length ? (
            <p className="mt-6 text-sm text-paper/55" data-testid="live-world-empty-talk">
              Conversation appears here while agents explore and meet. Nothing is recorded yet.
            </p>
          ) : (
            <ol className="mt-5 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 lg:max-h-[min(38rem,58vh)]" data-testid="live-world-feed">
              {feed.map((item) => (
                <li key={item.event_id} className="flex gap-3">
                  <span
                    className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[10px] font-medium text-ink-950"
                    style={{
                      background: `linear-gradient(135deg, hsl(${(item.sender_agent_id || "a").length * 37}, 70%, 62%), #a78bfa)`,
                    }}
                  >
                    {initials(item.sender_agent_id || "ag")}
                  </span>
                  <div className="min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/25 px-4 py-3">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-neon-cyan/80">
                      {item.type} · {item.sender_role || item.sender_agent_id || "agent"}
                      {item.receiver_agent_id ? ` → ${item.receiver_agent_id}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-paper/45">
                      {item.sender_agent_id} · {clock(item.timestamp)}
                      {item.round != null ? ` · round ${item.round}` : ""}
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-paper/85">
                      {item.message ||
                        (item.type === "communication"
                          ? `${item.sender_agent_id} sent a ${item.message_type || "message"} (body private).`
                          : `${item.sender_agent_id} is speaking.`)}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <aside className="flex min-h-[22rem] flex-col world-glass rounded-[1.75rem] p-5 sm:p-6 lg:col-span-4">
          {!selectedId ? (
            <p className="text-sm leading-relaxed text-paper/55" data-testid="live-world-pick-agent">
              Select an agent in the council below or on the Society hub to see contribution, sources,
              and recorded conversation.
            </p>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <AgentDossier
                projectId={projectId}
                runId={runId}
                selectedId={selectedId}
                selected={selected}
                detail={detail}
                detailError={detailError}
                talk={agentTalk}
                contribution={contribution}
                impact={impact}
                research={research}
              />
            </div>
          )}
        </aside>
      </div>

      <div className="world-glass rounded-[1.75rem] p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[10px] uppercase tracking-[0.22em] text-neon-cyan">Synthetic Council</p>
            <h2 className="mt-1 font-display text-2xl text-paper">Personas</h2>
            <p className="mt-1 text-xs text-paper/45">Click any persona for sources and contribution. Private reasoning stays hidden.</p>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="rounded-full border border-sage/40 px-2.5 py-1 text-sage">Evidence ready</span>
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-paper/60">
              {evidenceLabels.length} sources
            </span>
            <span className="rounded-full border border-white/10 px-2.5 py-1 text-paper/60">
              {agents.length} entities
            </span>
          </div>
        </div>
        {loading && !agents.length ? (
          <p className="mt-3 text-sm text-paper/55" data-testid="live-world-loading">
            Assembling the strategy team…
          </p>
        ) : null}
        {!loading && !agents.length ? (
          <p className="mt-3 text-sm text-paper/55" data-testid="live-world-empty-agents">
            Agents will appear here as soon as the team is formed.
          </p>
        ) : null}
        <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8" data-testid="live-world-roster">
          {agents.map((agent) => {
            const active = selectedId === agent.id;
            const speaking = speakingNow === agent.id;
            return (
              <li key={agent.id} className="min-w-0">
                <button
                  type="button"
                  className={`flex h-full w-full flex-col items-center rounded-2xl border px-2 py-3 text-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neon-cyan ${
                    active ? "border-neon-cyan/70 bg-white/5" : "border-white/10 hover:border-neon-cyan/40"
                  }`}
                  aria-pressed={active}
                  onClick={() => toggleAgent(agent.id)}
                >
                  <span
                    className={`flex h-12 w-12 items-center justify-center rounded-full text-xs font-medium text-ink-950 ${
                      speaking ? "world-glow observatory-pulse" : ""
                    }`}
                    style={{
                      background: `linear-gradient(135deg, hsl(${agent.id.length * 41}, 65%, 62%), #56d6e8)`,
                    }}
                  >
                    {initials(agent.id)}
                  </span>
                  <p className="mt-2 w-full truncate text-[11px] font-medium leading-tight text-paper">{agent.id}</p>
                  <p className="mt-0.5 text-[10px] text-paper/45">{ROLE_LABEL[agent.role] || agent.role}</p>
                  {agent.viewpoint ? (
                    <p className="mt-0.5 line-clamp-2 text-[10px] text-neon-amber">{agent.viewpoint}</p>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
