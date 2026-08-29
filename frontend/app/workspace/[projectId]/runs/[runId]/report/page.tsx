"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { IcsNotice } from "@/components/IcsNotice";
import { LaunchReport } from "@/components/LaunchReport";
import { RunNav } from "@/components/RunNav";
import { api, type DecisionPack } from "@/lib/api";

export default function ReportPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [pack, setPack] = useState<DecisionPack | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void api
      .getResult(params.runId)
      .then(setPack)
      .catch((err: Error) => setError(err.message));
  }, [params.runId]);

  const evidenceHref = `/workspace/${params.projectId}/runs/${params.runId}/evidence`;

  return (
    <Shell>
      <div className="mx-auto max-w-4xl space-y-6 px-6 py-12">
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}`}
          className="text-sm text-brass-400"
        >
          ← Back
        </Link>
        <h1 className="font-serif text-4xl text-paper">Launch report</h1>
        <RunNav projectId={params.projectId} runId={params.runId} />
        <IcsNotice />
        {error ? (
          <p className="text-sm text-paper/60">The recommendation is not ready yet.</p>
        ) : null}
        {pack ? <LaunchReport pack={pack} evidenceHref={evidenceHref} /> : null}
      </div>
    </Shell>
  );
}
