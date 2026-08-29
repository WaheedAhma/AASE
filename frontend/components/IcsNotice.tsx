export function IcsNotice() {
  return (
    <p className="ics-explainer rounded-lg border border-brass-500/30 bg-brass-500/10 px-3 py-2 text-xs leading-relaxed text-brass-400">
      Internal Consistency Score uses four parts: evidence coverage, judge agreement, branch
      stability, and verification pass rate. This measures agreement/coverage inside this run, not a
      real-world probability.
    </p>
  );
}
