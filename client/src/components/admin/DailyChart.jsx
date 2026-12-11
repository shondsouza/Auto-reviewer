import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDay } from '../../lib/format.js';
import { glassControl } from '../../lib/ui.js';
import { Panel } from './parts.jsx';
import { formatNumber } from '../../lib/visitor.js';

const METRICS = [
  { key: 'visitors', label: 'Visitors' },
  { key: 'views', label: 'Page views' },
  { key: 'prs', label: 'PRs' },
  { key: 'files', label: 'Files' },
];

function ChartTooltip({ active, payload, metric }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div className="glass rounded-xl px-3 py-2 text-sm">
      <p className="text-ink-2">{formatDay(d.date)}</p>
      <p className="font-medium tabular-nums">
        {formatNumber(d[metric.key])} {metric.label.toLowerCase()}
      </p>
    </div>
  );
}

/**
 * The last 14 days, one metric at a time (visitors, page views, PRs or files), with a table of
 * every number for exact values and screen readers.
 * @param {{ data: { date: string, prs: number, files: number, views?: number, visitors?: number }[] }} props
 */
export default function DailyChart({ data }) {
  const [metricKey, setMetricKey] = useState('visitors');
  const [asTable, setAsTable] = useState(false);
  const metric = METRICS.find((m) => m.key === metricKey);
  const rows = data.map((d) => ({ ...d, views: d.views ?? 0, visitors: d.visitors ?? 0 }));
  const total = rows.reduce((n, d) => n + d[metric.key], 0);

  return (
    <Panel
      title="Last 14 days"
      labelledBy="daily-heading"
      subtitle={
        asTable ? 'UTC days' : `${formatNumber(total)} ${metric.label.toLowerCase()} in total`
      }
      className="flex h-full flex-col"
      aside={
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className={`${glassControl} min-h-8 shrink-0 px-3 py-1 text-xs focus-visible:outline-2 focus-visible:outline-series`}
        >
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      }
    >
      {asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-surface text-left text-ink-3">
              <tr>
                <th scope="col" className="py-1 pr-3 font-medium">
                  Date (UTC)
                </th>
                {METRICS.map((m) => (
                  <th key={m.key} scope="col" className="py-1 pl-3 text-right font-medium">
                    {m.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="py-1 pr-3">{d.date}</td>
                  {METRICS.map((m) => (
                    <td key={m.key} className="py-1 pl-3 text-right">
                      {formatNumber(d[m.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <>
          <div role="group" aria-label="Metric" className="flex flex-wrap gap-1.5">
            {METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                aria-pressed={m.key === metricKey}
                onClick={() => setMetricKey(m.key)}
                className={`rounded-full px-3 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                  m.key === metricKey
                    ? 'bg-accent text-accent-ink'
                    : 'bg-white/[0.06] text-ink-2 hover:bg-white/[0.12]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div
            className="mt-3 min-h-52 flex-1"
            role="img"
            aria-label={`Bar chart: ${total} ${metric.label.toLowerCase()} in the last 14 days`}
          >
            <ResponsiveContainer
              width="100%"
              height="100%"
              initialDimension={{ width: 600, height: 208 }}
            >
              <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -20 }}>
                <CartesianGrid vertical={false} stroke="var(--grid)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatDay}
                  tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  interval="preserveStartEnd"
                  minTickGap={16}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: 'var(--ink-3)', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                  content={<ChartTooltip metric={metric} />}
                />
                <Bar
                  dataKey={metric.key}
                  fill="var(--series)"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={28}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </Panel>
  );
}
