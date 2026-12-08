import Link from "next/link";
import { WorldShell } from "@/components/WorldShell";
import { WorldHero } from "@/components/WorldHero";

export default function HomePage() {
  return (
    <WorldShell>
      <div className="grid items-start gap-10 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] xl:gap-14">
        <div>
          <WorldHero
            compact
            title="Hard decisions, argued in the open — then written as a brief you can defend."
            subtitle="AASE is not a chat log. Research passes a trust gate, specialists disagree on purpose, claims are checked, and the winner is replayed under stress. You approve. Nothing executes in the real world."
          />
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/workspace" className="world-cta px-8 py-3 text-sm">
              Open a workspace
            </Link>
            <a
              href="http://localhost:8000/docs"
              className="rounded-full border border-white/40 bg-white/5 px-7 py-3 text-sm font-medium text-paper hover:border-neon-cyan hover:bg-white/10"
            >
              API reference
            </a>
          </div>
        </div>
        <ul className="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
          {[
            {
              title: "Trusted evidence",
              body: "Web and files are untrusted until scanned. Agents never see raw poison.",
            },
            {
              title: "Disagreement by design",
              body: "Critics must name a defect or record the tests that found none.",
            },
            {
              title: "Honest uncertainty",
              body: "Internal Consistency Score — four parts. Never a fake success percentage.",
            },
          ].map((item) => (
            <li key={item.title} className="world-glass rounded-[1.75rem] p-6">
              <h2 className="font-display text-2xl text-paper">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-paper/55">{item.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </WorldShell>
  );
}
