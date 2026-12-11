import { useState } from 'react';
import { formatAgo, formatDateTime, formatTimeSpent } from '../../lib/format.js';
import { Avatar, BarList, Kpi, Panel, SourceBadge } from './parts.jsx';
import { flagOf, formatNumber, placeOf, whoOf } from '../../lib/visitor.js';

const deviceOf = (v) => [v.device, v.browser, v.os].filter(Boolean).join(' · ') || 'Unknown device';
const campaignOf = (v) =>
  v.utm ? [v.utm.source, v.utm.medium, v.utm.campaign].filter(Boolean).join(' / ') : null;
const asRows = (list = []) => list.map((r) => ({ label: r.label, value: r.visits }));

/** One person on the site right now. */
function OnlineCard({ visit: v }) {
  return (
    <li className="rounded-2xl border border-line bg-white/[0.03] p-3">
      <div className="flex items-center gap-2.5">
        <Avatar visit={v} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-mono text-sm">{whoOf(v)}</p>
          <p className="truncate text-xs text-ink-3">
            on <span className="font-mono text-ink-2">{v.lastPath}</span>
          </p>
        </div>
        <span className="shrink-0 text-xs text-ink-3 tabular-nums">{formatAgo(v.lastSeenAt)}</span>
      </div>
      <p className="mt-2.5 truncate text-sm">
        <span aria-hidden="true">{flagOf(v.country)} </span>
        {placeOf(v)}
      </p>
      <p className="truncate text-xs text-ink-3">{deviceOf(v)}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-ink-3">
        <SourceBadge visit={v} />
        <span className="tabular-nums">{formatTimeSpent(v.activeMs)} on site</span>
        <span className="tabular-nums">
          {v.views} {v.views === 1 ? 'page' : 'pages'}
        </span>
      </div>
    </li>
  );
}

/** Label and value for the expanded visit details. */
function Fact({ label, children, mono }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-3">{label}</dt>
      <dd className={`truncate ${mono ? 'font-mono text-xs leading-5' : 'text-sm'}`}>
        {children ?? '-'}
      </dd>
    </div>
  );
}

/** One visit: a one-line summary that opens to everything known about it. */
function VisitRow({ visit: v }) {
  const [open, setOpen] = useState(false);
  const id = `visit-${v.id}`;
  return (
    <li className="border-t border-line first:border-t-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="grid w-full grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-1 rounded-xl px-2 py-2.5 text-left hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-accent sm:grid-cols-[2rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_5rem_3.5rem_6rem]"
      >
        <Avatar visit={v} />
        <span className="min-w-0">
          <span className="block truncate font-mono text-sm">{whoOf(v)}</span>
          <span className="block truncate text-xs text-ink-3 sm:hidden">
            {flagOf(v.country)} {placeOf(v)} · {formatTimeSpent(v.activeMs)}
          </span>
        </span>
        <span className="hidden sm:block">
          <SourceBadge visit={v} />
        </span>
        <span className="hidden truncate text-sm sm:block">
          <span aria-hidden="true">{flagOf(v.country)} </span>
          {placeOf(v)}
        </span>
        <span className="hidden text-sm tabular-nums sm:block">{formatTimeSpent(v.activeMs)}</span>
        <span className="hidden text-sm tabular-nums sm:block">
          {v.views} {v.views === 1 ? 'pg' : 'pgs'}
        </span>
        <span className="flex items-center justify-end gap-2 text-xs text-ink-3 tabular-nums sm:justify-between">
          {formatAgo(v.startedAt)}
          <svg
            aria-hidden="true"
            viewBox="0 0 16 16"
            className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`}
          >
            <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </span>
      </button>
      {open && (
        <div id={id} className="mb-3 rounded-2xl bg-white/[0.03] p-3 sm:mx-2">
          <p className="mb-3 font-mono text-xs leading-6 break-words text-ink-2">
            {(v.pages ?? []).join(' → ')}
          </p>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
            <Fact label="Came from">
              <SourceBadge visit={v} />
            </Fact>
            <Fact label="Referrer">{v.referrerHost}</Fact>
            <Fact label="Campaign">{campaignOf(v)}</Fact>
            <Fact label="Started">{formatDateTime(v.startedAt)}</Fact>
            <Fact label="Location">
              {flagOf(v.country)} {placeOf(v)}
            </Fact>
            <Fact label="IP address" mono>
              {v.ip}
            </Fact>
            <Fact label="Time zone">{v.timezone}</Fact>
            <Fact label="Language">{v.language}</Fact>
            <Fact label="Device">{v.device}</Fact>
            <Fact label="Browser">{v.browser}</Fact>
            <Fact label="OS">{v.os}</Fact>
            <Fact label="Screen">{v.screen}</Fact>
            <Fact label="Time on site">{formatTimeSpent(v.activeMs)}</Fact>
            <Fact label="Pages">{v.views}</Fact>
            <Fact label="Last seen">{formatAgo(v.lastSeenAt)}</Fact>
            <Fact label="Visitor id" mono>
              {v.visitorId}
            </Fact>
          </dl>
        </div>
      )}
    </li>
  );
}

/** Who is here now, how visits arrive, and every recent visit in detail. */
export default function VisitorsTab({ visitors }) {
  const online = visitors.online ?? [];
  const sessions = visitors.sessions ?? [];
  const e = visitors.last7DaysVisits;
  return (
    <div className="space-y-4">
      <Panel
        title="Online now"
        labelledBy="online-heading"
        subtitle="Seen in the last 2 minutes"
        aside={
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs tabular-nums ${
              online.length ? 'bg-ok-bg text-ok-fg' : 'bg-idle-bg text-ink-3'
            }`}
          >
            {online.length} online
          </span>
        }
      >
        {online.length === 0 ? (
          <p className="text-sm text-ink-3">Nobody is on the site right now.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Online now">
            {online.map((v) => (
              <OnlineCard key={v.id} visit={v} />
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Visits, 7 days" value={formatNumber(e?.visits)} hint="One per browser tab" />
        <Kpi
          label="Avg. time on site"
          value={formatTimeSpent(e?.avgActiveMs)}
          hint="While the tab is in view"
        />
        <Kpi label="Pages per visit" value={e?.avgViews ?? 0} hint="Average, 7 days" />
        <Kpi label="Bounce rate" value={`${e?.bounceRate ?? 0}%`} hint="Left after one page" />
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <BarList
          title="How they arrived"
          subtitle="Visits, last 7 days"
          rows={asRows(e?.bySource)}
          empty="No visits yet."
        />
        <BarList
          title="Top sources"
          subtitle="Search engines, sites and apps, last 7 days"
          rows={asRows(e?.bySourceName)}
          empty="No search, social or link visits yet."
        />
        <BarList
          title="Top pages"
          subtitle="Page views, last 14 days"
          unit="page views"
          rows={(visitors.topPages ?? []).map((p) => ({ label: p.path, value: p.views }))}
          empty="No page views yet."
        />
        <BarList
          title="Campaigns"
          subtitle="Links tagged with utm_source, last 7 days"
          rows={asRows(e?.byCampaign)}
          empty="Add ?utm_source=…&utm_campaign=… to links you share to see them here."
        />
      </div>

      <Panel
        title="Recent visits"
        labelledBy="visits-heading"
        subtitle="Newest first. Open a visit for its pages, address, device and more."
      >
        {sessions.length === 0 ? (
          <p className="text-sm text-ink-3">No visits yet.</p>
        ) : (
          <>
            <div
              aria-hidden="true"
              className="hidden grid-cols-[2rem_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1.2fr)_5rem_3.5rem_6rem] gap-x-3 px-2 pb-1 text-xs text-ink-3 sm:grid"
            >
              <span />
              <span>Visitor</span>
              <span>Came from</span>
              <span>Location</span>
              <span>Time</span>
              <span>Pages</span>
              <span>Started</span>
            </div>
            <ul aria-label="Recent visits">
              {sessions.map((v) => (
                <VisitRow key={v.id} visit={v} />
              ))}
            </ul>
          </>
        )}
      </Panel>
    </div>
  );
}
