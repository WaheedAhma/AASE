export function WorldHero({
  kicker = "Adaptive Agent Society Engine",
  title = "Build the world before you make the decision.",
  subtitle = "Turn evidence into a synthetic society, explore futures, and leave with a brief you can defend — not a chat log.",
  compact = false,
}: {
  kicker?: string;
  title?: string;
  subtitle?: string;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "max-w-none text-left" : "mx-auto max-w-4xl text-center"}>
      <p className="text-[11px] uppercase tracking-[0.32em] text-neon-cyan/80">{kicker}</p>
      <h1
        className={`mt-2 font-display font-medium leading-[1.12] text-paper ${
          compact ? "text-2xl sm:text-3xl" : "text-3xl sm:text-5xl lg:text-[3.15rem]"
        }`}
      >
        {title}
      </h1>
      <p
        className={`mt-3 text-sm leading-relaxed text-paper/55 sm:text-base ${
          compact ? "max-w-3xl" : "mx-auto max-w-2xl"
        }`}
      >
        {subtitle}
      </p>
    </div>
  );
}
