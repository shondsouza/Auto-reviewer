import { formatDateTime } from '../../lib/format.js';
import { Panel } from './parts.jsx';
import { flagOf, placeOf } from '../../lib/visitor.js';

const COLUMNS = [
  'Time',
  'Page',
  'Who',
  'IP address',
  'Location',
  'Device',
  'Browser',
  'OS',
  'Screen',
  'Time zone',
  'Language',
  'Referrer',
];

/** Every logged page view, one row each, newest first: the raw data behind the Visitors tab. */
export default function LogTab({ rows }) {
  return (
    <Panel
      title="Page views"
      labelledBy="log-heading"
      subtitle={`The ${rows.length} newest page views. Kept for 30 days.`}
    >
      {rows.length === 0 ? (
        <p className="text-sm text-ink-3">No page views yet.</p>
      ) : (
        <div className="max-h-[70vh] overflow-auto rounded-xl">
          <table
            className="w-full text-left text-sm whitespace-nowrap"
            aria-label="Recent page views"
          >
            <thead className="sticky top-0 z-10 bg-surface text-ink-3">
              <tr>
                {COLUMNS.map((h) => (
                  <th key={h} scope="col" className="py-2 pr-4 font-medium">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((v) => (
                <tr key={v.id} className="border-t border-line hover:bg-white/[0.03]">
                  <td className="py-1.5 pr-4 tabular-nums">{formatDateTime(v.at)}</td>
                  <td className="py-1.5 pr-4 font-mono text-xs">{v.path}</td>
                  <td className="py-1.5 pr-4 font-mono text-xs">
                    {v.login ? `@${v.login}` : (v.visitorId ?? '-')}
                  </td>
                  <td className="py-1.5 pr-4 font-mono text-xs">{v.ip ?? '-'}</td>
                  <td className="py-1.5 pr-4">
                    <span aria-hidden="true">{flagOf(v.country)} </span>
                    {placeOf(v)}
                  </td>
                  <td className="py-1.5 pr-4">{v.device ?? '-'}</td>
                  <td className="py-1.5 pr-4">{v.browser ?? '-'}</td>
                  <td className="py-1.5 pr-4">{v.os ?? '-'}</td>
                  <td className="py-1.5 pr-4 tabular-nums">{v.screen ?? '-'}</td>
                  <td className="py-1.5 pr-4">{v.timezone ?? '-'}</td>
                  <td className="py-1.5 pr-4">{v.language ?? '-'}</td>
                  <td className="py-1.5">{v.referrerHost ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
