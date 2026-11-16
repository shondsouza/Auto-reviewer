import { Link } from 'react-router-dom';
import { SEVERITIES, formatDateTime, formatDuration, shortSha } from '../lib/format.js';
import SeverityBadge from './SeverityBadge.jsx';
import StatusBadge from './StatusBadge.jsx';

/** Table of reviews; each row links to the detail page. */
export default function ReviewsTable({ reviews }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Reviews, newest first</caption>
        <thead className="text-ink-3">
          <tr className="border-b border-line">
            <th scope="col" className="px-3 py-2 font-medium">
              Pull request
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Status
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              Issues
            </th>
            <th scope="col" className="hidden px-3 py-2 font-medium md:table-cell">
              Files
            </th>
            <th scope="col" className="hidden px-3 py-2 font-medium lg:table-cell">
              Model
            </th>
            <th scope="col" className="px-3 py-2 font-medium">
              When
            </th>
          </tr>
        </thead>
        <tbody>
          {reviews.map((r) => {
            const issues = SEVERITIES.filter((s) => r.severityCounts[s] > 0);
            return (
              <tr key={r.id} className="border-b border-line last:border-0 hover:bg-page">
                <td className="px-3 py-3">
                  <Link
                    to={`/reviews/${r.id}`}
                    className="font-medium hover:underline focus-visible:outline-2 focus-visible:outline-series"
                  >
                    {r.prTitle ?? `Pull request #${r.prNumber}`}
                  </Link>
                  <p className="text-xs text-ink-3">
                    {r.repoFullName}#{r.prNumber} · {shortSha(r.headSha)}
                  </p>
                </td>
                <td className="px-3 py-3">
                  <StatusBadge status={r.status} />
                </td>
                <td className="px-3 py-3">
                  {issues.length === 0 ? (
                    <span className="text-ink-3">None</span>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {issues.map((s) => (
                        <SeverityBadge key={s} severity={s} count={r.severityCounts[s]} />
                      ))}
                    </div>
                  )}
                </td>
                <td className="hidden px-3 py-3 text-ink-2 md:table-cell">
                  {r.filesReviewedCount} reviewed
                  {r.filesSkippedCount > 0 && `, ${r.filesSkippedCount} skipped`}
                </td>
                <td className="hidden px-3 py-3 text-ink-2 lg:table-cell">
                  {r.providers.length > 0 ? r.providers.join(' + ') : '-'}
                  <span className="text-ink-3"> · {formatDuration(r.durationMs)}</span>
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-ink-2">
                  <time dateTime={r.createdAt}>{formatDateTime(r.createdAt)}</time>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
