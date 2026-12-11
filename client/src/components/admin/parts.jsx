// Small building blocks shared by the admin tabs.
import { formatNumber } from '../../lib/visitor.js';

/** A titled glass panel. `aside` sits at the right of the title row (a count, a toggle). */
export function Panel({ title, subtitle, aside, children, className = '', labelledBy }) {
  return (
    <section className={`glass rounded-3xl p-4 sm:p-5 ${className}`} aria-labelledby={labelledBy}>
      {(title || aside) && (
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && (
              <h2 id={labelledBy} className="text-sm font-medium text-ink-2">
                {title}
              </h2>
            )}
            {subtitle && <p className="text-xs text-ink-3">{subtitle}</p>}
          </div>
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/** A compact headline number. `tone="live"` adds a pulsing dot when the value is above zero. */
export function Kpi({ label, value, hint, tone, onClick }) {
  const live = tone === 'live' && Number(value) > 0;
  const body = (
    <>
      <p className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.12em] text-ink-3">
        {tone === 'live' && (
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${live ? 'animate-pulse bg-ok-fg' : 'bg-line'}`}
          />
        )}
        {label}
      </p>
      <p
        className={`mt-2 text-3xl font-semibold tracking-tight tabular-nums ${live ? 'text-ok-fg' : ''}`}
      >
        {value}
      </p>
      {hint && <p className="mt-1 text-xs text-ink-3">{hint}</p>}
    </>
  );
  const box = 'glass rounded-3xl p-4 text-left sm:p-5';
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      className={`${box} glass-hover focus-visible:outline-2 focus-visible:outline-accent`}
    >
      {body}
    </button>
  ) : (
    <div className={box}>{body}</div>
  );
}

/** A ranked list with proportional bars and each row's share of the total. */
export function BarList({ title, subtitle, rows, empty, unit = 'visits' }) {
  const total = rows.reduce((n, r) => n + r.value, 0);
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Panel title={title} subtitle={subtitle}>
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">{empty}</p>
      ) : (
        <ul className="space-y-2.5" aria-label={title}>
          {rows.map((r) => (
            <li key={r.label} className="text-sm">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate" title={r.label}>
                  {r.label}
                </span>
                <span className="shrink-0 tabular-nums">
                  {formatNumber(r.value)}
                  <span className="ml-1.5 text-xs text-ink-3">
                    {Math.round((r.value / total) * 100)}%
                  </span>
                </span>
              </div>
              <div className="mt-1 h-1.5 rounded-full bg-white/[0.06]" aria-hidden="true">
                <div
                  className="h-1.5 rounded-full bg-[linear-gradient(90deg,var(--accent-deep),var(--series))]"
                  style={{ width: `${(r.value / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="sr-only">
        {formatNumber(total)} {unit} in total
      </p>
    </Panel>
  );
}

/** A labelled progress bar: amber from 80%, red from 95%. */
export function Meter({ label, used, cap, detail }) {
  const share = cap > 0 ? Math.min(1, used / cap) : 0;
  const pct = Math.round(share * 100);
  const color = share >= 0.95 ? 'bg-crit-fg' : share >= 0.8 ? 'bg-warn-fg' : 'bg-series';
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="tabular-nums">
          {formatNumber(used)} <span className="text-ink-3">/ {formatNumber(cap)}</span>
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-1.5 h-2 rounded-full bg-white/[0.06]"
      >
        <div className={`h-2 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-3">
        {pct}% used{detail ? ` · ${detail}` : ''}
      </p>
    </div>
  );
}

const SOURCE_TONES = {
  Search: 'bg-info-bg text-info-fg',
  AI: 'bg-warn-bg text-warn-fg',
  Social: 'bg-ok-bg text-ok-fg',
  GitHub: 'bg-idle-bg text-ink',
  Campaign: 'bg-ok-bg text-ok-fg',
};

/** "Search · Google" as a coloured pill. */
export function SourceBadge({ visit }) {
  const tone = SOURCE_TONES[visit.source] ?? 'bg-idle-bg text-idle-fg';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs whitespace-nowrap ${tone}`}
    >
      <span className="font-medium">{visit.source}</span>
      {visit.sourceName && visit.sourceName !== visit.source && <span>· {visit.sourceName}</span>}
    </span>
  );
}

/** A round initial for a visitor: the login's first letter, else a dot. */
export function Avatar({ visit }) {
  return (
    <span
      aria-hidden="true"
      className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-semibold ${
        visit.login ? 'bg-accent text-accent-ink' : 'bg-idle-bg text-ink-3'
      }`}
    >
      {visit.login ? visit.login[0].toUpperCase() : '•'}
    </span>
  );
}
