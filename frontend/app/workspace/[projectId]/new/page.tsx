"use client";

import { useParams } from "next/navigation";
import { WorldShell } from "@/components/WorldShell";
import { WorldHero } from "@/components/WorldHero";
import { NewRunForm } from "@/components/NewRunForm";
import { SourceUpload } from "@/components/SourceUpload";
import { WorldPipeline } from "@/components/WorldPipeline";

export default function NewRunPage() {
  const params = useParams<{ projectId: string }>();
  return (
    <WorldShell projectId={params.projectId}>
      <div className="space-y-6">
        <WorldHero compact />
        <NewRunForm projectId={params.projectId} variant="world" />
        <SourceUpload projectId={params.projectId} variant="seed" />
        <div data-testid="new-run-preview">
          <WorldPipeline
            step="evidence"
            evidenceLabels={["Upload a brief", "Add a web link", "Paste notes"]}
            conceptLabels={["Coverage", "Claims", "Risk", "Options", "Trust", "Time"]}
            agents={[]}
            branchNames={["Status quo", "Tiered launch", "Aggressive premium"]}
            icsValue="—"
            icsHint="ICS appears after the team produces a pack. It is not a real-world success percentage."
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="world-glass relative overflow-hidden rounded-[1.75rem] p-6">
            <div className="pointer-events-none absolute -right-6 -top-8 h-32 w-32 rounded-full bg-neon-cyan/10 blur-2xl" />
            <p className="text-[10px] uppercase tracking-[0.22em] text-neon-cyan">Recent project</p>
            <p className="mt-3 font-display text-2xl">This workspace</p>
            <p className="mt-2 text-sm leading-relaxed text-paper/55">
              After you start, each persona lists separately. Click one to see collected sources.
            </p>
          </div>
          <div className="world-glass rounded-[1.75rem] p-6">
            <p className="text-[10px] uppercase tracking-[0.22em] text-neon-cyan">Quick start</p>
            <ul className="mt-4 space-y-2 text-sm text-paper/65">
              <li className="rounded-xl border border-white/10 px-3 py-2">Seed evidence below the question</li>
              <li className="rounded-xl border border-white/10 px-3 py-2">Type the decision you need</li>
              <li className="rounded-xl border border-white/10 px-3 py-2">Build Analysis to assemble the council</li>
            </ul>
          </div>
          <div className="world-glass rounded-[1.75rem] p-6">
            <p className="text-[10px] uppercase tracking-[0.22em] text-neon-cyan">Synthetic Council</p>
            <p className="mt-3 text-sm leading-relaxed text-paper/55">
              AASE assembles a council tailored to your question. Avatars appear live on the run screen.
            </p>
            <div className="mt-4 flex -space-x-2">
              {["#56d6e8", "#a78bfa", "#fb923c", "#7d9b76", "#38bdf8"].map((color) => (
                <span
                  key={color}
                  className="h-10 w-10 rounded-full border border-black/40"
                  style={{ background: color }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </WorldShell>
  );
}
