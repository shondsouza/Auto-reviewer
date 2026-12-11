import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchAdminStats } from '../api/admin.js';
import LogTab from '../components/admin/LogTab.jsx';
import OverviewTab from '../components/admin/OverviewTab.jsx';
import VisitorsTab from '../components/admin/VisitorsTab.jsx';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFetch } from '../hooks/useFetch.js';
import { formatAgo } from '../lib/format.js';
import { glassControl } from '../lib/ui.js';

/** How often the page refreshes itself, so "Online now" stays current. */
const REFRESH_MS = 30 * 1000;

const NO_VISITS = {
  today: { views: 0, visitors: 0 },
  last7Days: { views: 0, visitors: 0 },
  topPages: [],
  topReferrers: [],
  recent: [],
  online: [],
  sessions: [],
};

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'visitors', label: 'Visitors' },
  { id: 'log', label: 'Log' },
];

/** Re-render every few seconds, so "updated 20s ago" keeps counting. */
function useNow(everyMs) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** Tabs that follow the WAI-ARIA pattern: arrow keys, Home and End move between them. */
function TabBar({ current, onChange, counts }) {
  const refs = useRef({});
  const onKeyDown = (e) => {
    const i = TABS.findIndex((t) => t.id === current);
    const next = {
      ArrowRight: (i + 1) % TABS.length,
      ArrowLeft: (i - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    onChange(TABS[next].id);
    refs.current[TABS[next].id]?.focus();
  };
  return (
    <div
      role="tablist"
      aria-label="Admin sections"
      onKeyDown={onKeyDown}
      className="glass inline-flex rounded-full p-1"
    >
      {TABS.map((t) => {
        const selected = t.id === current;
        return (
          <button
            key={t.id}
            ref={(el) => {
              refs.current[t.id] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={selected}
            aria-controls={`panel-${t.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.id)}
            className={`flex min-h-9 items-center gap-1.5 rounded-full px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
              selected ? 'bg-white/[0.14] text-ink' : 'text-ink-3 hover:text-ink'
            }`}
          >
            {t.label}
            {counts[t.id] > 0 && (
              <span className="rounded-full bg-ok-bg px-1.5 text-xs text-ok-fg tabular-nums">
                {counts[t.id]}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Operator view in three tabs: Overview, Visitors and Log. Non-admins see an unknown URL. */
export default function Admin() {
  useDocumentTitle('Admin');
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'overview';
  const setTab = (id) =>
    setParams(id === 'overview' ? {} : { tab: id }, { replace: true, preventScrollReset: true });

  // The loader remembers its last good answer: a failed background refresh keeps showing it
  // (marked stale) instead of blanking the page. Only a first load that fails shows "Not found".
  const lastGood = useRef(null);
  const fetcher = useCallback(async (signal) => {
    try {
      const stats = await fetchAdminStats(signal);
      lastGood.current = { stats, at: Date.now(), stale: false };
    } catch (err) {
      if (!lastGood.current || signal.aborted) throw err;
      lastGood.current = { ...lastGood.current, stale: true };
    }
    return lastGood.current;
  }, []);
  const { data: result, error, loading, retry } = useFetch(fetcher);
  const now = useNow(5000);
  // Refresh in the background (the numbers stay on screen) so "Online now" stays live.
  useEffect(() => {
    const timer = setInterval(retry, REFRESH_MS);
    return () => clearInterval(timer);
  }, [retry]);

  // 404 for non-admins, and any other failure: say nothing about why.
  if (error) return <EmptyState title="Not found">There is nothing at this address.</EmptyState>;
  if (!result) return <LoadingState label="Loading admin statistics" />;
  const { stats: data, at: updatedAt, stale } = result;

  const visitors = data.visitors ?? NO_VISITS;
  const online = visitors.online?.length ?? 0;

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
          <p className="mt-1 flex items-center gap-1.5 text-sm text-ink-3" aria-live="polite">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${stale ? 'bg-warn-fg' : 'animate-pulse bg-ok-fg'}`}
            />
            {stale
              ? `Could not refresh. Showing numbers from ${formatAgo(updatedAt, now)}.`
              : `Live · updated ${formatAgo(updatedAt, now)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={retry}
          disabled={loading}
          className={`${glassControl} inline-flex min-h-9 items-center gap-2 px-4 text-sm focus-visible:outline-2 focus-visible:outline-accent`}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`}
          >
            <path
              d="M13.5 8a5.5 5.5 0 1 1-1.6-3.9M13.5 2.5v3h-3"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          {loading ? 'Refreshing' : 'Refresh'}
        </button>
      </header>

      <TabBar current={tab} onChange={setTab} counts={{ visitors: online }} />

      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && (
          <OverviewTab data={{ ...data, visitors }} onShowVisitors={() => setTab('visitors')} />
        )}
        {tab === 'visitors' && <VisitorsTab visitors={visitors} />}
        {tab === 'log' && <LogTab rows={visitors.recent ?? []} />}
      </div>
    </div>
  );
}
