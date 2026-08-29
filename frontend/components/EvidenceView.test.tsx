import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EvidenceView } from "./EvidenceView";
import type { EvidenceResponse } from "@/lib/api";

const empty: EvidenceResponse = {
  run_id: "run-1",
  snapshot_version: "snap-1",
  sources: [],
  claims: [],
};

const withTrusted: EvidenceResponse = {
  run_id: "run-1",
  snapshot_version: "snap-1",
  sources: [
    {
      id: "src-1",
      uri: "https://example.com/pricing",
      title: "Public pricing page",
      source_class: "primary_official",
      trust_status: "trusted",
      snapshot_version: "snap-1",
      content: "List price is 19 EUR per seat.",
      provenance: { page: 1 },
      created_at: "2026-08-29T10:00:00Z",
      fingerprint_sha256: "abc",
      observed_at: "2026-08-29T10:00:00Z",
      freshness_days: 0,
      stale: false,
    },
  ],
  claims: [],
};

describe("EvidenceView", () => {
  it("handles empty claims without inventing a success probability", () => {
    render(<EvidenceView data={empty} />);
    expect(screen.getByTestId("claims-empty")).toBeInTheDocument();
    expect(screen.getByTestId("unknown-contradicted")).toBeInTheDocument();
    expect(screen.queryByText(/% chance/i)).not.toBeInTheDocument();
  });

  it("renders trusted sources separately from unknown/contradicted", () => {
    render(<EvidenceView data={withTrusted} />);
    expect(screen.getByText(/Public pricing page/)).toBeInTheDocument();
    expect(screen.getByText(/19 EUR per seat/)).toBeInTheDocument();
    expect(screen.getByText(/Unknown \/ Contradicted/)).toBeInTheDocument();
  });

  it("keeps quarantined sources out of the trusted list", () => {
    render(
      <EvidenceView
        data={{
          ...withTrusted,
          sources: [
            ...withTrusted.sources,
            {
              id: "q-1",
              uri: "https://blog.example/x",
              title: "Random blog",
              source_class: "unknown_web",
              trust_status: "quarantined",
              snapshot_version: "snap-1",
              content: "Uncorroborated web note.",
              provenance: {},
              created_at: "2026-08-29T10:00:00Z",
              fingerprint_sha256: "def",
            },
          ],
        }}
      />,
    );
    expect(screen.getByTestId("quarantined-sources")).toHaveTextContent("Random blog");
  });
});
