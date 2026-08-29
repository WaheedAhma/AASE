"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { RunNav } from "@/components/RunNav";
import { CandidateArena } from "@/components/CandidateArena";
import { api, type ArenaCandidate } from "@/lib/api";

export default function CandidatesPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [rows, setRows] = useState<ArenaCandidate[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getCandidates(params.runId)
      .then((body) => setRows(body.candidates))
      .catch((err: Error) => setError(err.message));
  }, [params.runId]);

  return (
    <Shell>
      <div className="mx-auto max-w-5xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Options</h1>
        <p className="text-paper/70">
          Every option the team considered, including where they disagreed.
        </p>
        <RunNav projectId={params.projectId} runId={params.runId} />
        {error ? <p className="text-sm text-clay">{error}</p> : <CandidateArena candidates={rows} />}
      </div>
    </Shell>
  );
}
