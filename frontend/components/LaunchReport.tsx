import type { DecisionPack } from "@/lib/api";
import { IcsBreakdown } from "./IcsBreakdown";

export function LaunchReport({
  pack,
  evidenceHref,
}: {
  pack: DecisionPack;
  evidenceHref: string;
}) {
  return (
    <article data-testid="launch-report" className="space-y-10">
      <p className="rounded-xl border border-brass-500/30 p-4 text-sm text-paper/80">
        This is a recommendation for human approval. The engine does not execute a launch.
      </p>
      <section>
        <h2 className="font-serif text-2xl text-paper">Executive summary</h2>
        <p className="mt-3 text-lg text-paper" data-testid="report-recommendation">
          {pack.recommendation}
        </p>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">
          Product, market, customer, competitor, PMF, and pricing
        </h2>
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
        <h2 className="font-serif text-2xl text-paper">Sales, marketing, and market trends</h2>
        <ul className="mt-3 list-disc pl-5 text-sm text-paper/75">
          {pack.assumptions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">Risk analysis</h2>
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
        <h2 className="font-serif text-2xl text-paper">Opinions, conflicts, and consensus</h2>
        <p className="mt-2 text-sm text-paper/70">Second-best option: {pack.second_best ?? "none"}</p>
        <ul className="mt-3 list-disc pl-5 text-sm text-paper/75">
          {pack.rationale.map((item) => (
            <li key={`op-${item}`}>{item}</li>
          ))}
        </ul>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">Recommended strategy and 30 / 60 / 90-day plan</h2>
        <p className="mt-2 text-paper">{pack.recommendation}</p>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-paper/75">
          {pack.decision_flip_conditions.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ol>
      </section>
      <section>
        <h2 className="font-serif text-2xl text-paper">Sources and unknowns</h2>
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
