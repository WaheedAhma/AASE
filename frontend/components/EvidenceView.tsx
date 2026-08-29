"use client";

import type { EvidenceResponse, EvidenceSource } from "@/lib/api";

function classLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function TrustedList({ sources }: { sources: EvidenceSource[] }) {
  if (sources.length === 0) {
    return (
      <p className="text-sm text-paper/50">
        No trusted sources in this snapshot yet. Untrusted web and files stay out of the strategy
        team until they pass the trust gate.
      </p>
    );
  }
  return (
    <ul className="space-y-4">
      {sources.map((source) => (
        <li key={source.id} className="rounded-xl border border-sage/30 bg-ink-900/60 p-4">
          <p className="text-sm text-paper">{source.title || source.uri || "Untitled source"}</p>
          <p className="mt-1 text-xs uppercase tracking-[0.16em] text-sage">
            {classLabel(source.source_class)} · trusted
          </p>
          <p className="mt-3 whitespace-pre-wrap text-sm text-paper/70">
            {(source.content || "").slice(0, 600)}
          </p>
          <p className="mt-2 text-xs text-paper/40">
            Freshness {source.created_at ? new Date(source.created_at).toLocaleString() : "unknown"} ·
            snapshot {source.snapshot_version ?? "—"}
          </p>
        </li>
      ))}
    </ul>
  );
}

export function EvidenceView({ data }: { data: EvidenceResponse }) {
  const trusted = data.sources.filter((row) => row.trust_status === "trusted");
  const claims = data.claims;
  const unknown = claims.filter((claim) => claim.status === "unknown" || claim.status === "contradicted");
  const supported = claims.filter((claim) => claim.status === "supported");

  return (
    <div className="space-y-10" data-testid="evidence-view">
      <section>
        <h2 className="font-serif text-2xl text-paper">Trusted sources</h2>
        <p className="mt-2 text-sm text-paper/60">
          Only sources that passed dedupe, injection, and secret scans. Claims are mapped here when
          verification runs in a later phase.
        </p>
        <div className="mt-5">
          {supported.length > 0 ? (
            <ul className="mb-6 space-y-3">
              {supported.map((claim, index) => (
                <li key={`${claim.claim}-${index}`} className="text-sm text-paper">
                  {claim.claim}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-6 text-sm text-paper/45" data-testid="claims-empty">
              No verified claims yet. This view will attach each claim to a trusted source once
              verification is in place.
            </p>
          )}
          <TrustedList sources={trusted} />
        </div>
      </section>
      <section
        data-testid="unknown-contradicted"
        className="rounded-2xl border border-clay/40 bg-clay/5 p-6"
      >
        <h2 className="font-serif text-2xl text-clay">Unknown / Contradicted</h2>
        <p className="mt-2 text-sm text-paper/60">
          Kept separate on purpose. Quarantined files never mix into the trusted list.
        </p>
        {unknown.length === 0 ? (
          <p className="mt-4 text-sm text-paper/50">
            Nothing is marked unknown or contradicted in this run. That is not a success score — it
            only means claim checking has not run yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-2 text-sm text-paper">
            {unknown.map((claim, index) => (
              <li key={`${claim.claim}-${index}`}>
                <span className="uppercase tracking-[0.14em] text-clay">{claim.status}</span>{" "}
                {claim.claim}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
