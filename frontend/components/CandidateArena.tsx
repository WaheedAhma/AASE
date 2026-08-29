"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ArenaCandidate } from "@/lib/api";

export function CandidateArena({ candidates }: { candidates: ArenaCandidate[] }) {
  const chart = candidates.map((row) => ({
    name: row.family,
    wins: row.pairwise.wins,
    losses: row.pairwise.losses,
  }));
  return (
    <div className="space-y-6" data-testid="candidate-arena">
      {chart.length > 0 ? (
        <div className="h-56 rounded-2xl border border-white/10 p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart}>
              <XAxis dataKey="name" tick={{ fill: "#f4efe6", fontSize: 10 }} />
              <YAxis tick={{ fill: "#f4efe6", fontSize: 10 }} />
              <Tooltip />
              <Bar dataKey="wins" fill="#7d9b76" name="Wins" />
              <Bar dataKey="losses" fill="#c17b5a" name="Losses" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : null}
      <ul className="space-y-4">
        {candidates.map((row) => (
          <li
            key={row.id}
            data-testid={`candidate-${row.family}`}
            className="rounded-2xl border border-white/10 p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-serif text-xl text-paper">{row.family}</h3>
              <span className="text-xs uppercase tracking-[0.14em] text-brass-400">{row.status}</span>
            </div>
            <p className="mt-2 text-sm text-paper/70">{row.summary}</p>
            <p className="mt-2 text-xs text-paper/50">
              Pairwise {row.pairwise.wins}–{row.pairwise.losses}
            </p>
            {row.disagreement ? (
              <p className="mt-2 text-sm text-clay" data-testid="disagreement">
                Specialists disagreed on this option. That is expected — the team is not a rubber stamp.
              </p>
            ) : null}
            <div className="mt-3 space-y-1 text-xs text-paper/60">
              {(row.critic[0]?.defects || []).map((defect) => (
                <p key={defect.item || defect.defect}>Defect: {defect.defect || defect.item}</p>
              ))}
              {row.critic[0]?.no_defect_record ? (
                <p>{row.critic[0].no_defect_record}</p>
              ) : null}
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {row.verification.map((item) => (
                <span
                  key={item.claim}
                  className={
                    item.status === "supported"
                      ? "rounded-full border border-sage/40 px-2 py-1 text-xs text-sage"
                      : "rounded-full border border-clay/40 px-2 py-1 text-xs text-clay"
                  }
                >
                  {item.status}
                </span>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
