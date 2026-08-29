import Link from "next/link";
import { Shell } from "@/components/Shell";

export default function HomePage() {
  return (
    <Shell>
      <section className="mx-auto max-w-6xl px-6 py-20">
        <p className="text-xs uppercase tracking-[0.28em] text-brass-400">Adaptive Agent Society Engine</p>
        <h1 className="mt-4 max-w-3xl font-serif text-5xl leading-tight text-paper sm:text-6xl">
          Hard decisions, argued in the open — then written as a brief you can defend.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-paper/70">
          AASE is not a chat log. It is a decision workspace: research passes a trust gate, specialists
          disagree on purpose, claims are checked, and the winner is replayed under stress. You approve.
          Nothing executes in the real world.
        </p>
        <div className="mt-10 flex flex-wrap gap-4">
          <Link
            href="/workspace"
            className="rounded-full bg-brass-500 px-6 py-3 text-sm font-medium text-ink-950 hover:bg-brass-400"
          >
            Open a workspace
          </Link>
          <a
            href="http://localhost:8000/docs"
            className="rounded-full border border-white/15 px-6 py-3 text-sm text-paper/80 hover:border-brass-500"
          >
            API reference
          </a>
        </div>
        <ul className="mt-16 grid gap-6 sm:grid-cols-3">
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
            <li key={item.title} className="rounded-2xl border border-white/10 bg-ink-800/60 p-6">
              <h2 className="font-serif text-xl text-paper">{item.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-paper/60">{item.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </Shell>
  );
}
