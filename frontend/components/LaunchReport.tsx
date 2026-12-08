import type { DecisionPack } from "@/lib/api";
import { IcsBreakdown } from "./IcsBreakdown";

const FAMILY: Record<string, string> = {
  launch_now: "Full launch now — sell widely this year.",
  staged_launch: "Launch in stages — start small, then expand.",
  price_change: "Launch with a different price plan.",
  partnership: "Enter with a partner instead of selling everything yourself.",
  delay_and_learn: "Wait, gather proof, then decide.",
  do_not_launch: "Do not launch this product in this market this year.",
  hybrid_controlled_beta:
    "Small controlled test (limited users, easy to stop) — not a full launch.",
  regional_pilot: "Try one region or city first.",
  enterprise_only: "Sell only to larger companies at first.",
  self_serve_plg: "Let customers sign up themselves, with light sales.",
  reseller_channel: "Sell through resellers.",
  wait_for_regulator: "Wait until the regulatory path is clearer.",
  cost_plus_pricing: "Price from your costs plus a margin.",
};

export function LaunchReport({
  pack,
  evidenceHref,
}: {
  pack: DecisionPack;
  evidenceHref: string;
}) {
  const headline = FAMILY[pack.recommendation] ?? pack.recommendation;
  const second = pack.second_best
    ? (FAMILY[pack.second_best] ?? pack.second_best)
    : "none";

  return (
    <article data-testid="launch-report" className="space-y-10">
      <p className="rounded-xl border border-brass-500/30 p-4 text-sm text-paper/80">
        This is a recommendation for human approval. The engine does not execute a launch. The
        “why” section is grounded in the full-team meeting (every agent spoke once), then
        edited against your question and trusted sources only.
      </p>
      <section>
        <h2 className="font-serif text-2xl text-paper">What should you do?</h2>
        <p className="mt-3 text-lg text-paper" data-testid="report-recommendation">
          {headline}{" "}
          <span className="block text-sm text-paper/45">{pack.recommendation}</span>
        </p>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">Why (in plain language)</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-paper/75">
          {pack.rationale.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm">
          {pack.evidence_refs.map((id) => (
            <a
              key={id}
              href={`${evidenceHref}#source-${id}`}
              className="mr-3 text-sage underline"
            >
              Source {id.slice(0, 8)}
            </a>
          ))}
        </p>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">What this report is assuming</h2>
        <ul className="mt-3 list-disc pl-5 text-sm text-paper/75">
          {pack.assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      {pack.expected_outcomes.length ? (
        <section>
          <h2 className="font-serif text-2xl text-paper">Three what-if cases (not a forecast)</h2>
          <ul className="mt-3 space-y-2 text-sm text-paper/75">
            {pack.expected_outcomes.map((row) => (
              <li key={row.branch} className="rounded-lg border border-white/10 p-3">
                <span className="text-paper">{row.branch}</span>
                {row.summary ? <p className="mt-1 text-paper/60">{row.summary}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <section>
        <h2 className="font-serif text-2xl text-paper">Risks</h2>
        <ul className="mt-3 space-y-2 text-sm">
          {pack.risks.map((risk) => (
            <li key={risk.title} className="rounded-lg border border-clay/30 p-3">
              <span className="uppercase tracking-[0.12em] text-clay">{risk.severity}</span>{" "}
              {risk.title}
              {risk.mitigation ? <p className="mt-1 text-paper/60">{risk.mitigation}</p> : null}
            </li>
          ))}
        </ul>
      </section>
      <IcsBreakdown data={pack.internal_consistency} />
      <section>
        <h2 className="font-serif text-2xl text-paper">Other option the team almost picked</h2>
        <p className="mt-2 text-sm text-paper/70">{second}</p>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">30 / 60 / 90-day plan</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-paper/75">
          {pack.decision_flip_conditions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">What we still do not know</h2>
        <p className="mt-2 text-sm">
          <a href={evidenceHref} className="text-sage underline">
            Open the evidence explorer
          </a>
        </p>
        <ul className="mt-3 list-disc pl-5 text-sm text-clay">
          {pack.unknowns.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">Run metadata</h2>
        <pre className="mt-3 overflow-auto rounded-xl bg-ink-950 p-4 text-xs text-paper/60">
          {JSON.stringify(pack.metadata, null, 2)}
        </pre>
      </section>
    </article>
  );
}
