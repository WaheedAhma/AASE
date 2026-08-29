"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Shell } from "@/components/Shell";
import { IcsNotice } from "@/components/IcsNotice";
import { RunLiveStatus } from "@/components/RunLiveStatus";
import { RunNav } from "@/components/RunNav";
import { LaunchReport } from "@/components/LaunchReport";
import { api, type DecisionPack, type Run } from "@/lib/api";

const DONE = new Set(["SYNTHESIZING", "DEGRADED_COMPLETE"]);

export default function RunStatusPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [run, setRun] = useState<Run | null>(null);
  const [pack, setPack] = useState<DecisionPack | null>(null);

  useEffect(() => {
    void api.getRun(params.runId).then((row) => {
      setRun(row);
      if (DONE.has(row.state)) {
        void api.getResult(params.runId).then(setPack).catch(() => undefined);
      }
    });
  }, [params.runId]);

  const evidenceHref = `/workspace/${params.projectId}/runs/${params.runId}/evidence`;

  return (
    <Shell>
      <div className="mx-auto max-w-4xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back to workspace
        </Link>
        <h1 className="font-serif text-4xl text-paper">
          {DONE.has(run?.state || "") ? "Your recommendation" : "Working the question"}
        </h1>
        <p className="text-paper/70">{run?.query}</p>
        <RunNav projectId={params.projectId} runId={params.runId} state={run?.state} />
        <IcsNotice />
        {pack ? (
          <LaunchReport pack={pack} evidenceHref={evidenceHref} />
        ) : (
          <RunLiveStatus runId={params.runId} initial={run ?? undefined} />
        )}
      </div>
    </Shell>
  );
}
