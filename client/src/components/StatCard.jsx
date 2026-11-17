const TONES = { critical: 'text-crit-fg', accent: 'text-accent' };

/** One headline number, with an optional one-line hint and a colour tone for emphasis. */
export default function StatCard({ label, value, hint, tone, className = '' }) {
  return (
    <div className={`glass rounded-3xl p-5 ${className}`}>
      <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-3">{label}</p>
      <p className={`mt-3 text-4xl font-semibold tracking-tight tabular-nums ${TONES[tone] ?? ''}`}>
        {value}
      </p>
      {hint && <p className="mt-1.5 text-xs text-ink-3">{hint}</p>}
    </div>
  );
}
