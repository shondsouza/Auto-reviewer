const TONES = { critical: 'text-crit-fg' };

/** One headline number, with an optional one-line hint and a colour tone for emphasis. */
export default function StatCard({ label, value, hint, tone }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-4">
      <p className="text-sm text-ink-2">{label}</p>
      <p className={`mt-1 text-3xl font-semibold tabular-nums ${TONES[tone] ?? ''}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}
