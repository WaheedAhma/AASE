import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BranchCard } from "@/lib/api";

function Metric({ label, value }: { label: string; value: number | null | undefined }) {
  const shown = value === null || value === undefined ? "—" : String(value);
  return (
    <p className="text-xs text-paper/60">
      {label} <span className="text-paper">{shown}</span>
    </p>
  );
}

export function ScenarioView({ branches }: { branches: BranchCard[] }) {
  const order = ["Base", "Optimistic", "Adverse"];
  const sorted = [...branches].sort(
    (a, b) => order.indexOf(a.name) - order.indexOf(b.name) || a.name.localeCompare(b.name),
  );
  return (
    <div className="space-y-6" data-testid="scenario-view">
      {sorted.length > 0 ? (
        <div className="h-48 rounded-2xl border border-white/10 p-3">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={sorted.map((row) => ({
                name: row.name,
                stability: row.outcome.stability ?? 0,
                risk: row.outcome.risk ?? 0,
              }))}
            >
              <XAxis dataKey="name" tick={{ fill: "#f4efe6", fontSize: 12 }} />
              <YAxis tick={{ fill: "#f4efe6", fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="stability" fill="#7d9b76" name="Stability" />
              <Bar dataKey="risk" fill="#c17b5a" name="Risk" />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : null}
      <div className="grid gap-4 lg:grid-cols-3">
      {sorted.map((branch) => (
        <article
          key={branch.id}
          data-testid={`branch-${branch.name.toLowerCase()}`}
          className="rounded-2xl border border-sage/25 bg-ink-900/50 p-5"
        >
          <h3 className="font-serif text-2xl text-paper">{branch.name}</h3>
          <p className="mt-2 text-xs uppercase tracking-[0.16em] text-sage">
            demand {branch.world_state.demand_index} · cost {branch.world_state.cost_index}
          </p>
          <div className="mt-4 space-y-1">
            <Metric label="Impact" value={branch.outcome.impact} />
            <Metric label="Feasibility" value={branch.outcome.feasibility} />
            <Metric label="Risk" value={branch.outcome.risk} />
            <Metric label="Stability" value={branch.outcome.stability} />
          </div>
          <ul className="mt-4 space-y-1 text-xs text-paper/55">
            {(branch.shocks || []).map((shock) => (
              <li key={`${shock.variable}-${shock.description}`}>{shock.description}</li>
            ))}
          </ul>
        </article>
      ))}
      </div>
    </div>
  );
}
