"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { IcsNotice } from "@/components/IcsNotice";
import { IcsBreakdown } from "@/components/IcsBreakdown";
import { RunNav } from "@/components/RunNav";
import { ScenarioView } from "@/components/ScenarioView";
import { api, type BranchesResponse } from "@/lib/api";

export default function ScenarioPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [data, setData] = useState<BranchesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getBranches(params.runId)
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, [params.runId]);

  return (
    <Shell>
      <div className="mx-auto max-w-6xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back to live run
        </Link>
        <h1 className="font-serif text-4xl text-paper">Scenario view</h1>
        <p className="text-paper/70">
          Base, Optimistic, and Adverse branches change explicit variables. This is a robustness
          test, not a forecast.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <IcsNotice />
        {data?.internal_consistency ? <IcsBreakdown data={data.internal_consistency} /> : null}
        {error ? <p className="text-sm text-clay">{error}</p> : null}
        {data ? <ScenarioView branches={data.branches} /> : <p className="text-sm text-paper/50">Loading branches…</p>}
      </div>
    </Shell>
  );
}
