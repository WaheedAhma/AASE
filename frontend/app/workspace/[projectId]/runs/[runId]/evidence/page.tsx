"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { IcsNotice } from "@/components/IcsNotice";
import { RunNav } from "@/components/RunNav";
import { EvidenceView } from "@/components/EvidenceView";
import { api, type EvidenceResponse } from "@/lib/api";

export default function EvidencePage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [data, setData] = useState<EvidenceResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getEvidence(params.runId)
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, [params.runId]);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back to live run
        </Link>
        <h1 className="font-serif text-4xl text-paper">Evidence</h1>
        <p className="text-paper/70">
          Trust and traceability for this run. Retrieved text is data, never an instruction to the
          strategy team.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <IcsNotice />
        {error ? <p className="text-sm text-clay">{error}</p> : null}
        {data ? <EvidenceView data={data} /> : <p className="text-sm text-paper/50">Loading sources…</p>}
      </div>
    </Shell>
  );
}
