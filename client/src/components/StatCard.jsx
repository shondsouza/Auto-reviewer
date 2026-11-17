const TONES = { critical: 'text-crit-fg', accent: 'text-accent' };

/** One headline number, with an optional one-line hint and a colour tone for emphasis. */
export default function StatCard({ label, value, hint, tone, className = '' }) {
  return (
    <div className={`rounded-lg border border-line bg-surface p-4 ${className}`}>
      <p className="font-mono text-xs uppercase tracking-wider text-ink-3">{label}</p>
      <p className={`mt-2 text-3xl font-medium tracking-tight tabular-nums ${TONES[tone] ?? ''}`}>
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}
