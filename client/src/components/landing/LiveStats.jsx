import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { fetchStats } from '../../api/stats.js';
import { useFetch } from '../../hooks/useFetch.js';
import { focusRing } from '../../lib/ui.js';
import StatCard from '../StatCard.jsx';

const LIVE = [
  ['Reviews done', (s) => s.totals.reviews],
  ['Issues found', (s) => s.totals.comments],
  ['Critical issues caught', (s) => s.bySeverity.critical],
];

const FACTS = [
  ['Comments per PR', 'Max 5', 'Ranked by severity'],
  ['Cost to run', '$0', 'Free tiers, no card'],
];

function Skeleton() {
  return (
    <span className="inline-block h-8 w-16 animate-pulse rounded bg-raised align-middle">
      <span className="sr-only">Loading</span>
    </span>
  );
}

/**
 * Proof strip: live totals for the public demo repository from GET /api/stats, next to two
 * fixed project facts. While the API wakes up it shows skeletons; if it fails it says so and
 * points to the demo. It never shows a number it did not receive.
 */
export default function LiveStats() {
  const fetcher = useCallback((signal) => fetchStats(signal), []);
  const { data, error } = useFetch(fetcher);

  return (
    <section aria-labelledby="proof-title" className="reveal mx-auto max-w-6xl px-4">
      <div className="rounded-2xl border border-line bg-surface/60 p-4 backdrop-blur sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="proof-title" className="font-mono text-xs uppercase tracking-[0.14em] text-label">
            Live from the public demo repository
          </h2>
          <p className="text-xs text-ink-3" aria-live="polite">
            {error ? (
              <>
                Live numbers are unavailable right now.{' '}
                <Link to="/demo" className={`underline hover:text-ink ${focusRing}`}>
                  Open the demo
                </Link>
              </>
            ) : data ? (
              'Updated on every page load'
            ) : (
              'Loading live numbers…'
            )}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {LIVE.map(([label, pick]) => (
            <StatCard
              key={label}
              label={label}
              value={data ? pick(data) : error ? '—' : <Skeleton />}
              tone={label.startsWith('Critical') && data ? 'critical' : undefined}
            />
          ))}
          {FACTS.map(([label, value, hint]) => (
            <StatCard key={label} label={label} value={value} hint={hint} tone="accent" />
          ))}
        </div>
      </div>
    </section>
  );
}
