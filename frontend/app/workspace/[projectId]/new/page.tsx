"use client";

import { useParams } from "next/navigation";
import { Shell } from "@/components/Shell";
import { NewRunForm } from "@/components/NewRunForm";

export default function NewRunPage() {
  const params = useParams<{ projectId: string }>();
  return (
    <Shell>
      <div className="mx-auto max-w-3xl px-6 py-12">
        <p className="text-xs uppercase tracking-[0.22em] text-brass-400">New question</p>
        <h1 className="mt-2 font-serif text-4xl text-paper">Brief the strategy team</h1>
        <p className="mt-3 text-paper/60">
          Write in plain language. You do not need to know what an agent, critic, or tournament is.
          We will show a live status after you start — spend and cancel stay visible the whole time.
        </p>
        <div className="mt-8">
          <NewRunForm projectId={params.projectId} />
        </div>
      </div>
    </Shell>
  );
}
