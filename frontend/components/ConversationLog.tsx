"use client";

export type ConversationTurn = {
  round: number | string;
  speaker_id: string;
  speaker_role: string;
  text: string;
  kind?: string;
};

export function ConversationLog({ turns }: { turns: ConversationTurn[] }) {
  if (!turns.length) {
    return (
      <p className="text-sm text-paper/55" data-testid="conversation-empty">
        The discussion log will appear after the team explores options.
      </p>
    );
  }
  return (
    <ol className="space-y-3" data-testid="conversation-log">
      {turns.map((turn, index) => (
        <li
          key={`${turn.speaker_id}-${index}`}
          className="rounded-xl border border-white/10 bg-ink-900/50 p-4"
        >
          <p className="text-xs uppercase tracking-[0.14em] text-brass-400">
            {turn.kind === "consensus" ? "Working agreement" : `Round ${turn.round}`} ·{" "}
            {turn.speaker_role}
          </p>
          <p className="mt-1 text-xs text-paper/45">{turn.speaker_id}</p>
          <p className="mt-2 text-sm text-paper/85">{turn.text}</p>
        </li>
      ))}
    </ol>
  );
}
