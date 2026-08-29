"use client";

import type { EvidenceClaim, EvidenceResponse, EvidenceSource } from "@/lib/api";

function classLabel(value: string): string {
  return value.replaceAll("_", " ");
}

function Freshness({ source }: { source: EvidenceSource }) {
  const when = source.observed_at || source.created_at;
  const stale = source.stale ? " · marked stale" : "";
  const days =
    source.freshness_days === null || source.freshness_days === undefined
      ? "unknown"
      : `${source.freshness_days}d old`;
  return (
    <p className="mt-2 text-xs text-paper/40">
      Freshness {when ? new Date(when).toLocaleString() : "unknown"} · {days}
      {stale} · snapshot {source.snapshot_version ?? "—"}
    </p>
  );
}

function SourceCard({ source, tone }: { source: EvidenceSource; tone: "trusted" | "held" }) {
  const border = tone === "trusted" ? "border-sage/30" : "border-clay/30";
  return (
    <li id={`source-${source.id}`} className={`rounded-xl border ${border} bg-ink-900/60 p-4`}>
      <p className="text-sm text-paper">{source.title || source.uri || "Untitled source"}</p>
      <p className="mt-1 text-xs uppercase tracking-[0.16em] text-paper">
        <span className={tone === "trusted" ? "text-sage" : "text-clay"}>
          {classLabel(source.source_class)}
        </span>
        {" · "}
        <span>{source.trust_status}</span>
      </p>
      <p className="mt-3 whitespace-pre-wrap text-sm text-paper/70">
        {(source.content || "").slice(0, 600)}
      </p>
      <Freshness source={source} />
    </li>
  );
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
        <SourceCard key={source.id} source={source} tone="trusted" />
      ))}
    </ul>
  );
}

function ClaimMeta({ claim }: { claim: EvidenceClaim }) {
  const bits = [
    claim.verifier,
    claim.resolution_method,
    claim.confidence === undefined ? undefined : `confidence ${claim.confidence}`,
    claim.notes,
  ].filter(Boolean);
  if (bits.length === 0) {
    return null;
  }
  return <p className="mt-1 text-xs text-paper/45">{bits.join(" · ")}</p>;
}

function SourceLinks({
  claim,
  sourcesById,
}: {
  claim: EvidenceClaim;
  sourcesById: Map<string, EvidenceSource>;
}) {
  const ids = claim.source_ids || [];
  if (ids.length === 0) {
    return null;
  }
  return (
    <p className="mt-2 text-xs text-sage">
      {ids.map((id, index) => {
        const source = sourcesById.get(id);
        const label = source?.title || source?.uri || id;
        const href = source?.uri || `#source-${id}`;
        return (
          <span key={id}>
            {index > 0 ? " · " : ""}
            <a
              href={href}
              className="underline decoration-sage/40 underline-offset-2"
              data-testid={`claim-source-${id}`}
            >
              {label}
            </a>
          </span>
        );
      })}
    </p>
  );
}

export function EvidenceView({ data }: { data: EvidenceResponse }) {
  const trusted = data.sources.filter((row) => row.trust_status === "trusted");
  const held = data.sources.filter(
    (row) => row.trust_status === "quarantined" || row.trust_status === "rejected",
  );
  const claims = data.claims;
  const unknown = claims.filter(
    (claim) => claim.status === "unknown" || claim.status === "contradicted",
  );
  const supported = claims.filter((claim) => claim.status === "supported");
  const sourcesById = new Map(data.sources.map((row) => [row.id, row]));

  return (
    <div className="space-y-10" data-testid="evidence-view">
      <section>
        <h2 className="font-serif text-2xl text-paper">Trusted sources</h2>
        <p className="mt-2 text-sm text-paper/60">
          Only sources that passed dedupe, injection, and secret scans. Supported claims link to
          those sources.
        </p>
        <div className="mt-5">
          {supported.length > 0 ? (
            <ul className="mb-6 space-y-3">
              {supported.map((claim, index) => (
                <li
                  key={`${claim.claim}-${index}`}
                  id={claim.id ? `claim-${claim.id}` : `claim-${index}`}
                  className="text-sm text-paper"
                  data-testid="supported-claim"
                  tabIndex={0}
                >
                  <p>{claim.claim}</p>
                  <ClaimMeta claim={claim} />
                  <SourceLinks claim={claim} sourcesById={sourcesById} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-6 text-sm text-paper/45" data-testid="claims-empty">
              No supported claims in this snapshot yet.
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
          Kept separate on purpose. Quarantined and rejected files never mix into the trusted list
          or into agent context packs.
        </p>
        {unknown.length === 0 && held.length === 0 ? (
          <p className="mt-4 text-sm text-paper/50">
            Nothing is marked unknown, contradicted, or quarantined in this run.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {unknown.length > 0 ? (
              <ul className="space-y-2 text-sm text-paper">
                {unknown.map((claim, index) => (
                  <li
                    key={`${claim.claim}-${index}`}
                    id={claim.id ? `claim-${claim.id}` : `claim-u-${index}`}
                    data-testid={`${claim.status}-claim`}
                    tabIndex={0}
                  >
                    <span className="uppercase tracking-[0.14em] text-clay">{claim.status}</span>{" "}
                    {claim.claim}
                    <ClaimMeta claim={claim} />
                  </li>
                ))}
              </ul>
            ) : null}
            {held.length > 0 ? (
              <ul className="space-y-4" data-testid="quarantined-sources">
                {held.map((source) => (
                  <SourceCard key={source.id} source={source} tone="held" />
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}
