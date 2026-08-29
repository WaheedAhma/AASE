"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { IcsNotice } from "@/components/IcsNotice";
import { RunLiveStatus } from "@/components/RunLiveStatus";
import { api, type Run } from "@/lib/api";

export default function RunStatusPage() {
  const params = useParams<{ projectId: string; runId: string }>();
  const [run, setRun] = useState<Run | null>(null);

  useEffect(() => {
    void api.getRun(params.runId).then(setRun);
  }, [params.runId]);

  return (
    <Shell>
      <div className="mx-auto max-w-3xl space-y-6 px-6 py-12">
        <Link href={`/workspace/${params.projectId}`} className="text-sm text-brass-400">
          ← Back to workspace
        </Link>
        <h1 className="font-serif text-4xl text-paper">Working the question</h1>
        <p className="text-paper/70">{run?.query}</p>
        <IcsNotice />
        <RunLiveStatus runId={params.runId} initial={run ?? undefined} />
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}/evidence`}
          className="inline-flex rounded-full border border-brass-500/40 px-4 py-2 text-sm text-brass-400 hover:bg-brass-500/10"
        >
          Open evidence view
        </Link>
        <Link
          href={`/workspace/${params.projectId}/runs/${params.runId}/scenario`}
          className="ml-3 inline-flex rounded-full border border-sage/40 px-4 py-2 text-sm text-sage hover:bg-sage/10"
        >
          Open scenario view
        </Link>
        <p className="text-xs text-paper/40">
          Society, candidate arena, and the full launch report arrive in later phases.
        </p>
      </div>
    </Shell>
  );
}
