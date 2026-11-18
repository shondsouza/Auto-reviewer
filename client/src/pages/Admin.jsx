import { useCallback } from 'react';
import { fetchAdminStats } from '../api/admin.js';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import StatCard from '../components/StatCard.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFetch } from '../hooks/useFetch.js';
import { formatDateTime } from '../lib/format.js';
import { helpfulStat } from '../lib/helpful.js';

const number = new Intl.NumberFormat('en');
const NO_VISITS = {
  today: { views: 0, visitors: 0 },
  last7Days: { views: 0, visitors: 0 },
  topPages: [],
  topReferrers: [],
  recent: [],
};

/** "Bengaluru, KA, IN", or "-" when the proxy did not say. */
const place = (v) => [v.city, v.region, v.country].filter(Boolean).join(', ') || '-';

/** A short ranked list: label on the left, count on the right. */
function TopList({ title, rows, empty }) {
  return (
    <section className="glass rounded-3xl p-4 sm:p-6">
      <h3 className="text-base font-semibold">{title}</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">{empty}</p>
      ) : (
        <ul className="mt-2 space-y-1 text-sm">
          {rows.map((r) => (
            <li key={r.label} className="flex justify-between gap-4 border-t border-line py-1">
              <span className="truncate">{r.label}</span>
              <span className="tabular-nums text-ink-2">{number.format(r.views)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The newest page views, one row each: when, who, where from and on what. */
function RecentVisits({ rows }) {
  return (
    <section className="glass rounded-3xl p-4 sm:p-6">
      <h3 className="text-base font-semibold">Recent visits</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">No visits yet.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm" aria-label="Recent visits">
            <thead className="text-ink-3">
              <tr>
                {[
                  'Time',
                  'Page',
                  'IP address',
                  'Location',
                  'Device',
                  'Browser',
                  'OS',
                  'Screen',
                  'Timezone',
                  'Language',
                  'From',
                  'Visitor',
                ].map((h) => (
                  <th key={h} className="py-1 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id} className="border-t border-line">
                  <td className="py-1 pr-4 tabular-nums">{formatDateTime(v.at)}</td>
                  <td className="py-1 pr-4 font-mono text-xs">{v.path}</td>
                  <td className="py-1 pr-4 font-mono text-xs">{v.ip ?? '-'}</td>
                  <td className="py-1 pr-4">{place(v)}</td>
                  <td className="py-1 pr-4">{v.device ?? '-'}</td>
                  <td className="py-1 pr-4">{v.browser ?? '-'}</td>
                  <td className="py-1 pr-4">{v.os ?? '-'}</td>
                  <td className="py-1 pr-4 tabular-nums">{v.screen ?? '-'}</td>
                  <td className="py-1 pr-4">{v.timezone ?? '-'}</td>
                  <td className="py-1 pr-4">{v.language ?? '-'}</td>
                  <td className="py-1 pr-4">{v.referrerHost ?? '-'}</td>
                  <td className="py-1 font-mono text-xs">
                    {v.login ? `@${v.login}` : (v.visitorId ?? '-')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/** Operator view: installs, activity, quota and site visitors. Non-admins see the same page as an unknown URL. */
export default function Admin() {
  useDocumentTitle('Admin');
  const fetcher = useCallback((signal) => fetchAdminStats(signal), []);
  const { data, error } = useFetch(fetcher);

  // 404 for non-admins, and any other failure: say nothing about why.
  if (error) return <EmptyState title="Not found">There is nothing at this address.</EmptyState>;
  if (!data) return <LoadingState label="Loading admin statistics" />;

  const { installations, activeInstallations, quotaToday: q, perDay } = data;
  const helpful = helpfulStat(data.helpful);
  const visitors = data.visitors ?? NO_VISITS;
  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-semibold tracking-tight">Admin</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Installations"
          value={installations.current}
          hint={`${installations.ever} ever installed`}
        />
        <StatCard
          label="Active installations"
          value={activeInstallations}
          hint="With a review in the last 14 days"
        />
        <StatCard
          label="Tokens used today"
          value={number.format(q.tokens)}
          hint={`of ${number.format(q.tokenCap)} (UTC day)`}
        />
        <StatCard label="Helpful rate" value={helpful.value} hint={helpful.hint} />
      </div>
      <p className="text-sm text-ink-2">
        Today: {q.files} files from {q.installationsActive} installations (cap{' '}
        {q.filesPerInstallationCap} per installation).
      </p>
      <section className="space-y-3" aria-labelledby="visitors-heading">
        <h2 id="visitors-heading" className="text-lg font-semibold">
          Visitors
        </h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Visits today"
            value={number.format(visitors.today.views)}
            hint="Page views (UTC day)"
          />
          <StatCard
            label="Visitors today"
            value={number.format(visitors.today.visitors)}
            hint="Unique people"
          />
          <StatCard
            label="Visits, 7 days"
            value={number.format(visitors.last7Days.views)}
            hint="Page views"
          />
          <StatCard
            label="Visitors, 7 days"
            value={number.format(visitors.last7Days.visitors)}
            hint="Daily unique visitors, added up"
          />
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          <TopList
            title="Top pages (14 days)"
            rows={visitors.topPages.map((p) => ({ label: p.path, views: p.views }))}
            empty="No visits yet."
          />
          <TopList
            title="Where visitors came from (14 days)"
            rows={visitors.topReferrers.map((r) => ({ label: r.host, views: r.views }))}
            empty="No visits yet."
          />
        </div>
        <RecentVisits rows={visitors.recent} />
      </section>
      <section className="glass rounded-3xl p-4 sm:p-6">
        <h2 className="text-lg font-semibold">Last 14 days</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-ink-3">
              <tr>
                <th className="py-1 pr-4 font-medium">Date (UTC)</th>
                <th className="py-1 pr-4 text-right font-medium">PRs</th>
                <th className="py-1 pr-4 text-right font-medium">Files</th>
                <th className="py-1 pr-4 text-right font-medium">Visits</th>
                <th className="py-1 text-right font-medium">Visitors</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {perDay.map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="py-1 pr-4">{d.date}</td>
                  <td className="py-1 pr-4 text-right">{d.prs}</td>
                  <td className="py-1 pr-4 text-right">{d.files}</td>
                  <td className="py-1 pr-4 text-right">{d.views ?? 0}</td>
                  <td className="py-1 text-right">{d.visitors ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
