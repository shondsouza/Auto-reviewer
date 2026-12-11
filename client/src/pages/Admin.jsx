import { useCallback, useEffect } from 'react';
import { fetchAdminStats } from '../api/admin.js';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import StatCard from '../components/StatCard.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFetch } from '../hooks/useFetch.js';
import { formatDateTime, formatTimeSpent } from '../lib/format.js';
import { helpfulStat } from '../lib/helpful.js';

const number = new Intl.NumberFormat('en');
const NO_VISITS = {
  today: { views: 0, visitors: 0 },
  last7Days: { views: 0, visitors: 0 },
  topPages: [],
  topReferrers: [],
  recent: [],
};
const NO_SESSION_STATS = {
  visits: 0,
  avgActiveMs: 0,
  avgViews: 0,
  bounceRate: 0,
  bySource: [],
  bySourceName: [],
  byCampaign: [],
};
/** How often the page refreshes itself, so "Online now" stays current. */
const REFRESH_MS = 30 * 1000;

/** "just now", "45s ago", "3m ago". */
const ago = (at, now = Date.now()) => {
  const ms = now - new Date(at).getTime();
  return ms < 5000 ? 'just now' : `${formatTimeSpent(ms).split(' ')[0]} ago`;
};

/** "Search · Google", "Direct", "Link · someblog.example". */
const sourceOf = (v) => (v.sourceName ? `${v.source} · ${v.sourceName}` : v.source);
const campaignOf = (v) =>
  v.utm ? [v.utm.source, v.utm.medium, v.utm.campaign].filter(Boolean).join(' / ') : '-';
const who = (v) => (v.login ? `@${v.login}` : (v.visitorId ?? '-'));
const deviceOf = (v) => [v.device, v.browser, v.os].filter(Boolean).join(' · ') || '-';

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
      <h3 className="text-base font-semibold">Recent page views</h3>
      {rows.length === 0 ? (
        <p className="mt-2 text-sm text-ink-3">No visits yet.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table
            className="w-full whitespace-nowrap text-left text-sm"
            aria-label="Recent page views"
          >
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

/** A wide table that scrolls sideways on small screens. */
function DetailTable({ label, headers, rows, renderRow, empty }) {
  if (rows.length === 0) return <p className="mt-2 text-sm text-ink-3">{empty}</p>;
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full whitespace-nowrap text-left text-sm" aria-label={label}>
        <thead className="text-ink-3">
          <tr>
            {headers.map((h) => (
              <th key={h} className="py-1 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{rows.map(renderRow)}</tbody>
      </table>
    </div>
  );
}

const td = 'py-1 pr-4';
const mono = `${td} font-mono text-xs`;

/** Everyone with the site open in the last two minutes. */
function OnlineNow({ rows }) {
  return (
    <section className="glass rounded-3xl p-4 sm:p-6" aria-labelledby="online-heading">
      <h3 id="online-heading" className="flex items-center gap-2 text-base font-semibold">
        <span
          aria-hidden="true"
          className={`h-2.5 w-2.5 rounded-full ${rows.length ? 'bg-ok-fg animate-pulse' : 'bg-line'}`}
        />
        Online now <span className="tabular-nums text-ink-2">({rows.length})</span>
      </h3>
      <DetailTable
        label="Online now"
        empty="Nobody is on the site right now."
        rows={rows}
        headers={[
          'Who',
          'On page',
          'Location',
          'IP address',
          'Device',
          'Came from',
          'Time on site',
          'Pages',
          'Last seen',
        ]}
        renderRow={(v) => (
          <tr key={v.id} className="border-t border-line">
            <td className={mono}>{who(v)}</td>
            <td className={mono}>{v.lastPath}</td>
            <td className={td}>{place(v)}</td>
            <td className={mono}>{v.ip ?? '-'}</td>
            <td className={td}>{deviceOf(v)}</td>
            <td className={td}>{sourceOf(v)}</td>
            <td className={`${td} tabular-nums`}>{formatTimeSpent(v.activeMs)}</td>
            <td className={`${td} tabular-nums`}>{v.views}</td>
            <td className="py-1 tabular-nums">{ago(v.lastSeenAt)}</td>
          </tr>
        )}
      />
    </section>
  );
}

/** The newest visits (one browser tab each), with everything known about them. */
function RecentSessions({ rows }) {
  return (
    <section className="glass rounded-3xl p-4 sm:p-6">
      <h3 className="text-base font-semibold">Recent visits</h3>
      <p className="text-sm text-ink-3">
        One row per browser tab: how they arrived, what they looked at and for how long.
      </p>
      <DetailTable
        label="Recent visits"
        empty="No visits yet."
        rows={rows}
        headers={[
          'Started',
          'Who',
          'Came from',
          'Campaign',
          'Time on site',
          'Pages',
          'Path',
          'Location',
          'IP address',
          'Device',
          'Browser',
          'OS',
          'Screen',
          'Timezone',
          'Language',
          'Last seen',
        ]}
        renderRow={(v) => (
          <tr key={v.id} className="border-t border-line">
            <td className={`${td} tabular-nums`}>{formatDateTime(v.startedAt)}</td>
            <td className={mono}>{who(v)}</td>
            <td className={td} title={v.referrerHost ?? undefined}>
              {sourceOf(v)}
            </td>
            <td className={td}>{campaignOf(v)}</td>
            <td className={`${td} tabular-nums`}>{formatTimeSpent(v.activeMs)}</td>
            <td className={`${td} tabular-nums`}>{v.views}</td>
            <td className={mono}>{(v.pages ?? []).join(' → ')}</td>
            <td className={td}>{place(v)}</td>
            <td className={mono}>{v.ip ?? '-'}</td>
            <td className={td}>{v.device ?? '-'}</td>
            <td className={td}>{v.browser ?? '-'}</td>
            <td className={td}>{v.os ?? '-'}</td>
            <td className={`${td} tabular-nums`}>{v.screen ?? '-'}</td>
            <td className={td}>{v.timezone ?? '-'}</td>
            <td className={td}>{v.language ?? '-'}</td>
            <td className="py-1 tabular-nums">{ago(v.lastSeenAt)}</td>
          </tr>
        )}
      />
    </section>
  );
}

/** Operator view: installs, activity, quota and site visitors. Non-admins see the same page as an unknown URL. */
export default function Admin() {
  useDocumentTitle('Admin');
  const fetcher = useCallback((signal) => fetchAdminStats(signal), []);
  const { data, error, retry } = useFetch(fetcher);
  // Refresh in the background (the numbers stay on screen) so "Online now" stays live.
  useEffect(() => {
    const timer = setInterval(retry, REFRESH_MS);
    return () => clearInterval(timer);
  }, [retry]);

  // 404 for non-admins, and any other failure: say nothing about why.
  if (error) return <EmptyState title="Not found">There is nothing at this address.</EmptyState>;
  if (!data) return <LoadingState label="Loading admin statistics" />;

  const { installations, activeInstallations, quotaToday: q, perDay } = data;
  const helpful = helpfulStat(data.helpful);
  const visitors = data.visitors ?? NO_VISITS;
  const engagement = visitors.last7DaysVisits ?? NO_SESSION_STATS;
  const asRows = (list) => list.map((r) => ({ label: r.label, views: r.visits }));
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
            label="Page views today"
            value={number.format(visitors.today.views)}
            hint="Page views (UTC day)"
          />
          <StatCard
            label="Visitors today"
            value={number.format(visitors.today.visitors)}
            hint="Unique people"
          />
          <StatCard
            label="Page views, 7 days"
            value={number.format(visitors.last7Days.views)}
            hint="Page views"
          />
          <StatCard
            label="Visitors, 7 days"
            value={number.format(visitors.last7Days.visitors)}
            hint="Daily unique visitors, added up"
          />
        </div>
        <OnlineNow rows={visitors.online ?? []} />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Visits, 7 days"
            value={number.format(engagement.visits)}
            hint="Browser tabs, not page views"
          />
          <StatCard
            label="Avg. time on site"
            value={formatTimeSpent(engagement.avgActiveMs)}
            hint="Average per visit, tab visible"
          />
          <StatCard
            label="Pages per visit"
            value={engagement.avgViews}
            hint="Average, last 7 days"
          />
          <StatCard
            label="Bounce rate"
            value={`${engagement.bounceRate}%`}
            hint="Visits that saw one page"
          />
        </div>
        <div className="grid gap-3 lg:grid-cols-3">
          <TopList
            title="How they arrived (7 days)"
            rows={asRows(engagement.bySource)}
            empty="No visits yet."
          />
          <TopList
            title="Top sources (7 days)"
            rows={asRows(engagement.bySourceName)}
            empty="No search, social or link visits yet."
          />
          <TopList
            title="Campaigns (7 days)"
            rows={asRows(engagement.byCampaign)}
            empty="No links with utm_ tags used yet."
          />
        </div>
        <RecentSessions rows={visitors.sessions ?? []} />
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
