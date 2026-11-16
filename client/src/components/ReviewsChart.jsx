import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDay } from '../lib/format.js';

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const { date, count } = payload[0].payload;
  return (
    <div className="rounded-md border border-line bg-surface px-3 py-2 text-sm shadow">
      <p className="text-ink-2">{formatDay(date)}</p>
      <p className="font-medium tabular-nums">
        {count} {count === 1 ? 'review' : 'reviews'}
      </p>
    </div>
  );
}

/**
 * Reviews per day for the last 30 days. One series, so no legend: the card title names it.
 * A table view is available for screen readers and anyone who wants exact numbers.
 * @param {{ data: { date: string, count: number }[] }} props
 */
export default function ReviewsChart({ data }) {
  const [asTable, setAsTable] = useState(false);
  const total = data.reduce((n, d) => n + d.count, 0);

  return (
    <section
      className="flex h-full flex-col rounded-xl border border-line bg-surface p-4"
      aria-label="Reviews per day"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-ink-2">Reviews per day</h2>
          <p className="text-xs text-ink-3">Last 30 days (UTC) · {total} total</p>
        </div>
        <button
          type="button"
          onClick={() => setAsTable((v) => !v)}
          className="rounded-md border border-line min-h-9 px-3 py-1 text-xs text-ink-2 hover:bg-page focus-visible:outline-2 focus-visible:outline-series"
        >
          {asTable ? 'Show chart' : 'Show table'}
        </button>
      </div>

      {asTable ? (
        <div className="mt-3 max-h-60 overflow-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Reviews per day, last 30 days</caption>
            <thead className="text-left text-ink-3">
              <tr>
                <th scope="col" className="py-1 font-medium">
                  Day
                </th>
                <th scope="col" className="py-1 text-right font-medium">
                  Reviews
                </th>
              </tr>
            </thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.date} className="border-t border-line">
                  <td className="py-1">{formatDay(d.date)}</td>
                  <td className="py-1 text-right tabular-nums">{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div
          className="mt-3 min-h-56 flex-1"
          role="img"
          aria-label={`Bar chart: ${total} reviews in the last 30 days`}
        >
          <ResponsiveContainer
            width="100%"
            height="100%"
            initialDimension={{ width: 600, height: 224 }}
          >
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -20 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis
                dataKey="date"
                tickFormatter={formatDay}
                interval={4}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--ink-3)', fontSize: 12 }}
              />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--grid)', opacity: 0.6 }} />
              {/* Thin bars with a 4px rounded top; the gap between bars is wider than the bar's edge. */}
              <Bar
                dataKey="count"
                fill="var(--series)"
                maxBarSize={14}
                radius={[4, 4, 0, 0]}
                isAnimationActive={false}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}
