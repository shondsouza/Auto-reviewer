/** A short ranked list with proportional bars, e.g. issues by category. Every row is labelled and numbered. */
export default function BreakdownCard({ title, rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="glass rounded-3xl p-5" aria-label={title}>
      <h2 className="text-sm font-medium text-ink-2">{title}</h2>
      <ul className="mt-4 space-y-3">
        {rows.map((row) => (
          <li
            key={row.label}
            className="grid grid-cols-[7.5rem_1fr_2rem] items-center gap-2 text-sm"
          >
            <span>{row.label}</span>
            <span className="h-2 rounded-full bg-white/[0.06]" aria-hidden="true">
              <span
                className="block h-2 rounded-full bg-[linear-gradient(90deg,var(--accent-deep),var(--series))]"
                style={{ width: `${(row.value / max) * 100}%` }}
              />
            </span>
            <span className="text-right tabular-nums">{row.value}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
