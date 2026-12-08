"use client";

const STEPS = [
  {
    title: "Your question",
    body: "Query, market, constraints. This is the first input every agent sees.",
  },
  {
    title: "Research + uploads",
    body: "Project files and (if allowed) web hits become raw candidates.",
  },
  {
    title: "Trust gate",
    body: "Trusted stays. Quarantined / rejected never enter an agent pack.",
  },
  {
    title: "Private pack",
    body: "Each role retrieves only matching trusted chunks. No shared dump of every page.",
  },
  {
    title: "Opening",
    body: "Explore writes a seat-specific opening from the pack + role template.",
  },
  {
    title: "Meeting prompt",
    body: "Live system prompt + role line + last 4 teammate lines. Memory store is write-only in explore.",
  },
  {
    title: "Report",
    body: "Editor prompt reads the full transcript and trusted sources.",
  },
];

export function AgentIntakeFlow() {
  return (
    <ol
      className="grid gap-3 md:grid-cols-7"
      data-testid="agent-intake-flow"
      aria-label="How agents get data, memory, and prompts"
    >
      {STEPS.map((step, index) => (
        <li
          key={step.title}
          className="relative rounded-xl border border-white/10 bg-ink-900/40 p-3"
        >
          <p className="text-[10px] uppercase tracking-[0.16em] text-brass-400">
            {String(index + 1).padStart(2, "0")}
          </p>
          <p className="mt-1 text-sm font-medium text-paper">{step.title}</p>
          <p className="mt-1 text-xs leading-5 text-paper/60">{step.body}</p>
        </li>
      ))}
    </ol>
  );
}
