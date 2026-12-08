"use client";

import { useId } from "react";
import type { AgentSpecPayload } from "@/lib/api";

const STAGES = [
  { id: "evidence", label: "Evidence", caption: "Reality seed" },
  { id: "intelligence", label: "Intelligence", caption: "Structure & insight" },
  { id: "society", label: "Society", caption: "Stakeholders & forces" },
  { id: "simulation", label: "Simulation", caption: "Explore futures" },
  { id: "outcome", label: "Outcome", caption: "Internal consistency" },
] as const;

export type WorldPipelineStep = (typeof STAGES)[number]["id"];

export const ROLE_SHORT: Record<string, string> = {
  research: "Research",
  domain_expert: "Domain",
  proposer: "Proposer",
  critic: "Critic",
  verifier: "Verifier",
  judge: "Judge",
  synthesizer: "Synthesis",
  population: "Public",
  orchestrator: "Chair",
};

const ROLE_COLOR: Record<string, string> = {
  research: "#56d6e8",
  domain_expert: "#7dd3fc",
  proposer: "#a78bfa",
  critic: "#fb923c",
  verifier: "#34d399",
  judge: "#f0abfc",
  synthesizer: "#fbbf24",
  population: "#94a3b8",
  orchestrator: "#e2e8f0",
};

const DOC_COLORS = ["#56d6e8", "#a78bfa", "#fb923c", "#34d399"];
const SIM_COLORS = ["#56d6e8", "#a78bfa", "#38bdf8", "#fb923c"];
const GHOST_BRANCHES = ["Status quo", "Tiered launch", "Aggressive premium"];

export function pipelineStepFromState(state: string | undefined): WorldPipelineStep {
  if (!state) return "evidence";
  if (["CREATED", "NORMALIZED"].includes(state)) return "evidence";
  if (state === "RESEARCHING") return "intelligence";
  if (state === "FORMING_SOCIETY") return "society";
  if (["EXPLORING", "VERIFYING", "REPLAYING"].includes(state)) return "simulation";
  if (["SYNTHESIZING", "DEGRADED_COMPLETE"].includes(state)) return "outcome";
  return "society";
}

function icsRatio(value: string): number {
  if (value === "—" || value.trim() === "") return 0;
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n <= 1) return n;
  if (n <= 100) return n / 100;
  return 1;
}

function graphLayout(labels: string[]) {
  const fallback = ["Coverage", "Claims", "Risk", "Options", "Trust", "Time", "Cost"];
  const items = (labels.length ? labels : fallback).slice(0, 7);
  return items.map((label, i) => {
    const angle = (i / items.length) * Math.PI * 2 - Math.PI / 2;
    return {
      label: label.slice(0, 16),
      x: 140 + Math.cos(angle) * 88,
      y: 128 + Math.sin(angle) * 80,
    };
  });
}

function hubXY(index: number, total: number) {
  const n = Math.max(total, 1);
  if (n <= 12) {
    const angle = (index / n) * Math.PI * 2 - Math.PI / 2;
    const radius = 38;
    return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle), angle, radius, ring: 0 };
  }
  const outer = Math.ceil(n * 0.5);
  const mid = Math.ceil(n * 0.32);
  let ring = 0;
  let i = index;
  let count = outer;
  let radius = 41;
  if (index >= outer + mid) {
    ring = 2;
    i = index - outer - mid;
    count = n - outer - mid;
    radius = 24;
  } else if (index >= outer) {
    ring = 1;
    i = index - outer;
    count = mid;
    radius = 33;
  }
  const angle = (i / Math.max(count, 1)) * Math.PI * 2 - Math.PI / 2 + ring * 0.09;
  return { x: 50 + radius * Math.cos(angle), y: 50 + radius * Math.sin(angle), angle, radius, ring };
}

function fileKind(label: string): string {
  if (/\.pdf/i.test(label)) return "PDF";
  if (/\.xlsx?/i.test(label)) return "XLS";
  if (/\.docx?/i.test(label)) return "DOC";
  if (/^https?:/i.test(label)) return "WEB";
  return "SRC";
}

const PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  left: `${8 + ((i * 7) % 38)}%`,
  top: `${16 + ((i * 17) % 62)}%`,
  delay: `${(i % 10) * 0.22}s`,
  size: 2 + (i % 3),
}));

const SPARKS = Array.from({ length: 16 }, (_, i) => {
  const angle = (i / 16) * Math.PI * 2;
  const r = 28 + (i % 5) * 9;
  return { x: 140 + Math.cos(angle) * r, y: 128 + Math.sin(angle) * r * 0.9 };
});

export function WorldPipeline({
  step,
  evidenceLabels,
  conceptLabels,
  agents,
  speakingNow,
  selectedId,
  onSelectAgent,
  branchNames,
  exchanges,
  icsValue,
  icsHint,
  recommendedPath,
}: {
  step: WorldPipelineStep;
  evidenceLabels: string[];
  conceptLabels: string[];
  agents: AgentSpecPayload[];
  speakingNow?: string | null;
  selectedId?: string | null;
  onSelectAgent?: (id: string) => void;
  branchNames: string[];
  exchanges?: { from: string; to: string }[];
  icsValue: string;
  icsHint: string;
  recommendedPath?: string;
}) {
  const nodes = graphLayout(conceptLabels);
  const files = (evidenceLabels.length ? evidenceLabels : ["Brief", "Notes", "Link"]).slice(0, 4);
  const awaitingBranches = branchNames.length === 0;
  const branches = (awaitingBranches ? GHOST_BRANCHES : branchNames).slice(0, 4);
  const ratio = icsRatio(icsValue);
  const circumference = 2 * Math.PI * 50;
  const awaitingPack = !recommendedPath && (icsValue === "—" || icsValue.trim() === "");
  const recommended = recommendedPath || (awaitingPack ? "Awaiting pack" : branchNames[0] || "Awaiting pack");
  const indexById = new Map(agents.map((agent, index) => [agent.id, index]));
  const liveArcs = (exchanges ?? []).slice(-12);
  const uid = useId().replace(/:/g, "");
  const groups = new Set(agents.map((agent) => ROLE_SHORT[agent.role] || agent.role)).size;
  const speakingLabel = (() => {
    const speaker = agents.find((agent) => agent.id === speakingNow);
    if (!speaker) return null;
    return ROLE_SHORT[speaker.role] || speaker.role;
  })();

  return (
    <article
      className="world-pipeline world-glass relative overflow-hidden rounded-[28px] px-3 py-5 sm:px-5"
      data-testid="live-world-pipeline"
      aria-label="Run pipeline"
    >
      <svg
        className="pointer-events-none absolute inset-x-4 top-[48%] hidden h-20 -translate-y-1/2 lg:block"
        viewBox="0 0 1000 80"
        aria-hidden
      >
        <defs>
          <linearGradient id={`${uid}-flow`} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0%" stopColor="#56d6e8" stopOpacity="0.15" />
            <stop offset="42%" stopColor="#7dd3fc" stopOpacity="0.85" />
            <stop offset="72%" stopColor="#a78bfa" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#fb923c" stopOpacity="0.45" />
          </linearGradient>
        </defs>
        <path
          className="world-flow-river"
          d="M8 40 C 180 8, 340 70, 500 40 S 780 6, 992 42"
          stroke={`url(#${uid}-flow)`}
        />
      </svg>

      <div className="relative flex snap-x snap-mandatory gap-2 overflow-x-auto pb-2 xl:grid xl:grid-cols-5 xl:overflow-visible xl:pb-0">
        {STAGES.map((stage) => {
          const active = step === stage.id;
          return (
            <section
              key={stage.id}
              className={`relative flex min-h-[24rem] w-[min(100%,20rem)] shrink-0 snap-start flex-col overflow-hidden rounded-2xl px-2 pb-10 pt-3 sm:min-h-[26rem] xl:min-h-[28rem] xl:w-auto xl:min-w-0 ${
                active
                  ? "bg-cyan-400/[0.04] shadow-[0_0_0_1px_rgba(86,214,232,0.45),0_0_36px_rgba(56,189,248,0.12)]"
                  : ""
              }`}
            >
              <header className="text-center">
                <p className="text-[11px] font-semibold uppercase tracking-[0.34em] text-paper">{stage.label}</p>
                <p className="mt-1 text-[10px] tracking-wide text-paper/40">{stage.caption}</p>
              </header>

              {stage.id === "evidence" ? (
                <div className="relative mt-4 flex-1">
                  <div className="relative z-[1] ml-1 h-24 w-[4.6rem]">
                    {files.slice(0, 3).map((label, i) => (
                      <div
                        key={`stack-${label}-${i}`}
                        className="absolute h-[5.4rem] w-[3.6rem] rounded-md border border-white/15 bg-gradient-to-br from-slate-800/90 to-slate-950 shadow-[0_10px_24px_rgba(0,0,0,0.45)]"
                        style={{
                          left: i * 10,
                          top: i * 6,
                          transform: `rotate(${-10 + i * 8}deg)`,
                          boxShadow: `0 0 16px ${DOC_COLORS[i % 4]}33`,
                        }}
                      >
                        <span
                          className="absolute left-1 top-1 rounded px-1 text-[7px] font-semibold text-ink-950"
                          style={{ background: DOC_COLORS[i % 4] }}
                        >
                          {fileKind(label)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="relative z-[1] mt-3 space-y-2 pr-10">
                    {files.map((label, i) => (
                      <div
                        key={`${label}-${i}`}
                        className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/50 px-2 py-1.5 backdrop-blur-sm"
                      >
                        <span
                          className="flex h-7 w-7 items-center justify-center rounded-md text-[8px] font-semibold text-ink-950"
                          style={{ background: DOC_COLORS[i % 4] }}
                        >
                          {fileKind(label)}
                        </span>
                        <span className="truncate text-[11px] text-paper/90">{label}</span>
                      </div>
                    ))}
                  </div>
                  {PARTICLES.map((p, i) => (
                    <span
                      key={i}
                      className="world-particle-funnel absolute rounded-full bg-neon-cyan"
                      style={{
                        left: p.left,
                        top: p.top,
                        width: p.size,
                        height: p.size,
                        animationDelay: p.delay,
                        boxShadow: "0 0 10px #56d6e8",
                      }}
                    />
                  ))}
                  <p className="absolute bottom-0 left-0 right-0 text-center text-[9px] uppercase tracking-[0.16em] text-paper/35">
                    {files.length} sources
                  </p>
                </div>
              ) : null}

              {stage.id === "intelligence" ? (
                <div className="relative mt-1 flex-1">
                  <svg className="h-[21rem] w-full" viewBox="0 0 280 260" aria-hidden>
                    {SPARKS.map((spark, i) => (
                      <circle key={`spark-${i}`} cx={spark.x} cy={spark.y} r="1.15" fill="#56d6e8" opacity="0.35" />
                    ))}
                    {nodes.map((node, i) => {
                      const next = nodes[(i + 1) % nodes.length];
                      const live = Boolean(
                        speakingLabel && (node.label === speakingLabel || next.label === speakingLabel),
                      );
                      const d = `M ${node.x} ${node.y} L ${next.x} ${next.y}`;
                      const spoke = `M 140 128 L ${node.x} ${node.y}`;
                      const spokeLive = speakingLabel === node.label;
                      return (
                        <g key={`mesh-${node.label}`}>
                          <path
                            className={live ? "world-intel-line-live" : "world-intel-line"}
                            d={d}
                            stroke={live ? "rgba(86,214,232,0.75)" : "rgba(86,214,232,0.2)"}
                            strokeWidth={live ? 1.5 : 0.85}
                          />
                          <path
                            className={spokeLive ? "world-intel-line-live" : "world-intel-line"}
                            d={spoke}
                            stroke={spokeLive ? "rgba(167,139,250,0.9)" : "rgba(125,211,252,0.32)"}
                            strokeWidth={spokeLive ? 1.8 : 1}
                          />
                          <circle r={spokeLive ? 2.4 : 1.4} fill={spokeLive ? "#eef4fb" : "#56d6e8"}>
                            <animateMotion dur={spokeLive ? "1.15s" : `${2.1 + (i % 3) * 0.4}s`} repeatCount="indefinite" path={spoke} />
                          </circle>
                        </g>
                      );
                    })}
                    <circle cx="140" cy="128" r="22" fill="none" stroke="rgba(86,214,232,0.18)" strokeWidth="8" />
                    <circle cx="140" cy="128" r="16" fill="rgba(6,10,20,0.96)" stroke="rgba(86,214,232,0.55)" strokeWidth="1.4" />
                    {nodes.map((node) => {
                      const live = speakingLabel === node.label;
                      const agentId = agents.find((agent) => (ROLE_SHORT[agent.role] || agent.role) === node.label)?.id;
                      return (
                        <g
                          key={node.label}
                          className={onSelectAgent && agentId ? "cursor-pointer" : undefined}
                          onClick={() => agentId && onSelectAgent?.(agentId)}
                        >
                          <circle
                            cx={node.x}
                            cy={node.y}
                            r={live ? 7.2 : 5.6}
                            fill={live ? "#c4a574" : "#56d6e8"}
                            className={live ? "observatory-pulse" : undefined}
                            style={{ filter: live ? "drop-shadow(0 0 6px #c4a574)" : "drop-shadow(0 0 5px #56d6e8)" }}
                          />
                          <text x={node.x} y={node.y - 13} textAnchor="middle" fill="#eef4fb" fontSize="10" opacity="0.92">
                            {node.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                  <p className="absolute bottom-0 left-0 right-0 text-center text-[9px] uppercase tracking-[0.16em] text-paper/35">
                    {nodes.length} insights
                  </p>
                </div>
              ) : null}

              {stage.id === "society" ? (
                <div className="relative mt-2 flex-1">
                  <div className="relative mx-auto aspect-square h-auto w-full max-w-[21.5rem]" data-testid="live-world-graph">
                    <div className="pointer-events-none absolute inset-[6%] rounded-full border border-neon-cyan/20" />
                    <div className="pointer-events-none absolute inset-[18%] rounded-full border border-dashed border-neon-violet/25" />
                    <div className="world-orbit pointer-events-none absolute inset-[32%] rounded-full border border-white/10" />
                    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 100 100" aria-hidden>
                      <defs>
                        <radialGradient id={`${uid}-radar`} cx="50%" cy="50%" r="55%">
                          <stop offset="0%" stopColor="#56d6e8" stopOpacity="0.5" />
                          <stop offset="100%" stopColor="#56d6e8" stopOpacity="0" />
                        </radialGradient>
                      </defs>
                      <g className="world-radar" style={{ transformOrigin: "50px 50px" }}>
                        <path d="M50 50 L94 38 A46 46 0 0 1 88 70 Z" fill={`url(#${uid}-radar)`} opacity="0.55" />
                      </g>
                      {liveArcs.map((link, i) => {
                        const from = indexById.get(link.from);
                        const to = indexById.get(link.to);
                        if (from == null || to == null || from === to) return null;
                        const a = hubXY(from, agents.length);
                        const b = hubXY(to, agents.length);
                        const live = speakingNow === link.from;
                        const d = `M ${a.x} ${a.y} Q 50 50 ${b.x} ${b.y}`;
                        return (
                          <g key={`${link.from}-${link.to}-${i}`}>
                            <path
                              className={live ? "world-arc" : undefined}
                              d={d}
                              fill="none"
                              stroke={live ? "#eef4fb" : "rgba(86,214,232,0.22)"}
                              strokeWidth={live ? 1.4 : 0.5}
                            />
                            {live ? (
                              <circle r="1.6" fill="#eef4fb">
                                <animateMotion dur="1.05s" repeatCount="indefinite" path={d} />
                              </circle>
                            ) : null}
                          </g>
                        );
                      })}
                    </svg>
                    <div className="absolute left-1/2 top-1/2 z-[1] w-28 -translate-x-1/2 -translate-y-1/2 text-center">
                      <p className="font-display text-[2.7rem] leading-none tracking-tight text-paper">{agents.length}</p>
                      <p className="mt-1 text-[9px] uppercase tracking-[0.22em] text-paper/45">Entities</p>
                    </div>
                    {(agents.length ? agents : []).map((agent, index) => {
                      const pos = hubXY(index, agents.length);
                      const speaking = speakingNow === agent.id;
                      const selected = selectedId === agent.id;
                      const color = ROLE_COLOR[agent.role] || "#56d6e8";
                      const name = ROLE_SHORT[agent.role] || agent.role;
                      const ox = Math.cos(pos.angle) * 22;
                      const oy = Math.sin(pos.angle) * 22;
                      return (
                        <button
                          key={agent.id}
                          type="button"
                          title={`${agent.id} · ${name}`}
                          onClick={() => onSelectAgent?.(agent.id)}
                          className="absolute z-[2] -translate-x-1/2 -translate-y-1/2"
                          style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                        >
                          <span
                            className={`flex h-6 w-6 items-center justify-center rounded-full border text-[8px] font-semibold ${
                              speaking
                                ? "world-glow observatory-pulse border-white/80 text-ink-950"
                                : selected
                                  ? "border-white/55 text-paper"
                                  : "border-white/20 text-paper/90"
                            }`}
                            style={{ background: speaking ? color : `${color}40` }}
                          >
                            {name.slice(0, 1)}
                          </span>
                          <span
                            className="pointer-events-none absolute left-1/2 top-1/2 z-[3] w-[3.5rem] text-center text-[7px] font-medium uppercase leading-tight tracking-wide text-paper/85"
                            style={{ transform: `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))` }}
                          >
                            {name}
                          </span>
                        </button>
                      );
                    })}
                    {!agents.length
                      ? Array.from({ length: 24 }, (_, index) => {
                          const pos = hubXY(index, 24);
                          return (
                            <span
                              key={index}
                              className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                              style={{
                                left: `${pos.x}%`,
                                top: `${pos.y}%`,
                                background: DOC_COLORS[index % 4],
                                opacity: 0.45,
                              }}
                            />
                          );
                        })
                      : null}
                  </div>
                  <p className="absolute bottom-0 left-0 right-0 text-center text-[9px] uppercase tracking-[0.16em] text-paper/35">
                    {groups || 0} stakeholder groups
                  </p>
                </div>
              ) : null}

              {stage.id === "simulation" ? (
                <div className="relative mt-4 flex-1">
                  <svg className="h-[20rem] w-full" viewBox="0 0 240 220" aria-hidden>
                    <defs>
                      <filter id={`${uid}-sim`} x="-30%" y="-30%" width="160%" height="160%">
                        <feGaussianBlur stdDeviation="2.1" result="b" />
                        <feMerge>
                          <feMergeNode in="b" />
                          <feMergeNode in="SourceGraphic" />
                        </feMerge>
                      </filter>
                    </defs>
                    {branches.map((name, i) => {
                      const y = 42 + i * 44;
                      const color = SIM_COLORS[i % 4];
                      const d = `M8 ${y} C 70 ${y - 28 - i * 2}, 140 ${y + 32}, 228 ${y - 6 + i * 3}`;
                      return (
                        <g key={name} filter={`url(#${uid}-sim)`} opacity={awaitingBranches ? 0.38 : 0.95}>
                          <path className="world-sim-path" d={d} stroke={color} />
                          <circle cx="228" cy={y - 6 + i * 3} r="3.6" fill={color} />
                          {!awaitingBranches ? (
                            <text x="10" y={y - 14} fill="#eef4fb" fontSize="10" opacity="0.78">
                              {name.slice(0, 22)}
                            </text>
                          ) : null}
                        </g>
                      );
                    })}
                    {awaitingBranches ? (
                      <text x="120" y="118" textAnchor="middle" fill="#eef4fb" fontSize="12" opacity="0.7">
                        Awaiting branches
                      </text>
                    ) : null}
                  </svg>
                  <p className="absolute bottom-0 left-0 right-0 text-center text-[9px] uppercase tracking-[0.16em] text-paper/35">
                    {awaitingBranches ? "Scenarios pending" : `${branches.length} scenarios`}
                  </p>
                </div>
              ) : null}

              {stage.id === "outcome" ? (
                <div className="mt-5 flex flex-1 flex-col items-center px-1">
                  <div className="relative h-[11.5rem] w-[11.5rem]">
                    <svg viewBox="0 0 120 120" className="h-full w-full" aria-hidden>
                      <defs>
                        <linearGradient id={`${uid}-ics`} x1="0" y1="0" x2="1" y2="1">
                          <stop offset="0%" stopColor="#56d6e8" />
                          <stop offset="55%" stopColor="#fbbf24" />
                          <stop offset="100%" stopColor="#a78bfa" />
                        </linearGradient>
                      </defs>
                      <circle cx="60" cy="60" r="50" fill="rgba(6,10,18,0.72)" stroke="rgba(255,255,255,0.06)" strokeWidth="10" />
                      <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="8" />
                      <circle
                        cx="60"
                        cy="60"
                        r="50"
                        fill="none"
                        stroke={`url(#${uid}-ics)`}
                        strokeWidth="8"
                        strokeDasharray={circumference}
                        strokeDashoffset={circumference * (1 - ratio)}
                        strokeLinecap="round"
                        transform="rotate(-90 60 60)"
                        style={{ filter: ratio ? "drop-shadow(0 0 8px rgba(251,191,36,0.45))" : undefined }}
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                      <p className="text-[9px] uppercase tracking-[0.22em] text-paper/50">ICS</p>
                      <p className="mt-1 font-display text-[2.55rem] leading-none text-paper">{icsValue}</p>
                    </div>
                  </div>
                  <p className="mt-3 max-w-[13.5rem] text-center text-[10px] leading-relaxed text-paper/45">{icsHint}</p>
                  <div
                    className={`mt-4 w-full rounded-xl px-3 py-2.5 text-center ${
                      awaitingPack
                        ? "border border-white/10 bg-white/[0.03]"
                        : "border border-amber-300/45 bg-amber-300/[0.08] shadow-[0_0_24px_rgba(251,191,36,0.12)]"
                    }`}
                  >
                    <p className="text-[8px] uppercase tracking-[0.2em] text-amber-200/80">Recommended path</p>
                    <p className="mt-1 text-[12px] leading-snug text-paper">{recommended}</p>
                  </div>
                </div>
              ) : null}
            </section>
          );
        })}
      </div>
    </article>
  );
}
