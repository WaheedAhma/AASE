import type { ConsistencyBreakdown } from "@/lib/api";

const LABELS: { key: keyof Omit<ConsistencyBreakdown, "explainer" | "composite">; label: string }[] =
  [
    { key: "evidence_coverage", label: "Evidence coverage" },
    { key: "judge_agreement", label: "Judge agreement" },
    { key: "branch_stability", label: "Branch stability" },
    { key: "verification_pass_rate", label: "Verification pass rate" },
  ];

export function IcsBreakdown({ data }: { data: ConsistencyBreakdown }) {
  return (
    <section data-testid="ics-breakdown" className="rounded-2xl border border-brass-500/30 p-5">
      <h2 className="font-serif text-xl text-paper">Internal Consistency Score</h2>
      <p className="mt-2 text-sm text-paper/60">{data.explainer}</p>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2">
        {LABELS.map((row) => (
          <li key={row.key} className="rounded-xl bg-ink-900/60 p-3 text-sm text-paper">
            <p className="text-xs uppercase tracking-[0.14em] text-brass-400">{row.label}</p>
            <p className="mt-1 font-medium">{data[row.key]}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
