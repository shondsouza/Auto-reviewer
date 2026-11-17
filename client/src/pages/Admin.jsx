import { useCallback } from 'react';
import { fetchAdminStats } from '../api/admin.js';
import EmptyState from '../components/EmptyState.jsx';
import LoadingState from '../components/LoadingState.jsx';
import StatCard from '../components/StatCard.jsx';
import { useDocumentTitle } from '../hooks/useDocumentTitle.js';
import { useFetch } from '../hooks/useFetch.js';
import { helpfulStat } from '../lib/helpful.js';

const number = new Intl.NumberFormat('en');

/** Operator view: installs, activity and quota. Non-admins see the same page as an unknown URL. */
export default function Admin() {
  useDocumentTitle('Admin');
  const fetcher = useCallback((signal) => fetchAdminStats(signal), []);
  const { data, error } = useFetch(fetcher);

  // 404 for non-admins, and any other failure: say nothing about why.
  if (error) return <EmptyState title="Not found">There is nothing at this address.</EmptyState>;
  if (!data) return <LoadingState label="Loading admin statistics" />;

  const { installations, activeInstallations, quotaToday: q, perDay } = data;
  const helpful = helpfulStat(data.helpful);
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Admin</h1>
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
      <section className="rounded-lg border border-line bg-surface p-3 sm:p-4">
        <h2 className="text-lg font-semibold">Last 14 days</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-ink-3">
              <tr>
                <th className="py-1 pr-4 font-medium">Date (UTC)</th>
                <th className="py-1 pr-4 text-right font-medium">PRs</th>
                <th className="py-1 text-right font-medium">Files</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {perDay.map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="py-1 pr-4">{d.date}</td>
                  <td className="py-1 pr-4 text-right">{d.prs}</td>
                  <td className="py-1 text-right">{d.files}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
