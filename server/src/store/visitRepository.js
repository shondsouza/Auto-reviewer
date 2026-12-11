import { randomBytes } from 'node:crypto';
import { utcDay } from './usageRepository.js';
import { VisitLog } from './visitLogModel.js';
import { Visit } from './visitModel.js';
import { VisitSession } from './visitSessionModel.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_COUNTERS_MS = 30 * DAY_MS;
const KEEP_MARKERS_MS = 2 * DAY_MS;
const DUPLICATE_KEY = 11000;

const inc = (_id, fields, extra, expiresAt) =>
  Visit.updateOne(
    { _id },
    { $inc: fields, $setOnInsert: { ...extra, expiresAt } },
    { upsert: true },
  );

// One salt per UTC day, shared by every server instance through the database and cached here.
let saltCache = { day: null, salt: null };

/**
 * The random salt for visitor hashes on this UTC day. Created on first use; deleted by the TTL
 * index two days later, after which that day's hashes cannot be recomputed from an address.
 * @param {Date} [now]
 * @returns {Promise<string>}
 */
export async function getVisitSalt(now = new Date()) {
  const day = utcDay(now);
  if (saltCache.day === day) return saltCache.salt;
  const _id = `${day}:salt`;
  const doc = await Visit.findOneAndUpdate(
    { _id },
    {
      $setOnInsert: {
        day,
        kind: 'salt',
        salt: randomBytes(32).toString('hex'),
        expiresAt: new Date(now.getTime() + KEEP_MARKERS_MS),
      },
    },
    { upsert: true, returnDocument: 'after' },
  ).lean();
  saltCache = { day, salt: doc.salt };
  return doc.salt;
}

/** Forget the cached salt (tests clear the database between cases). */
export const forgetVisitSalt = () => {
  saltCache = { day: null, salt: null };
};

/**
 * Count one page view and log it. A visitor's first view of the day also counts as a unique
 * visitor.
 * @param {{ path: string, referrerHost?: string | null, visitorHash: string, now?: Date,
 *   details?: { ip?: string | null, country?: string | null, region?: string | null,
 *     city?: string | null, browser?: string | null, os?: string | null, device?: string | null,
 *     timezone?: string | null, screen?: string | null, language?: string | null,
 *     login?: string | null } }} visit
 *   `referrerHost` is set only on the first view of a visit ("(direct)" when there was none).
 */
export async function recordVisit({
  path,
  referrerHost = null,
  visitorHash,
  details = {},
  now = new Date(),
}) {
  const day = utcDay(now);
  const keep = new Date(now.getTime() + KEEP_COUNTERS_MS);

  let isNew = false;
  try {
    const res = await Visit.updateOne(
      { _id: `${day}:visitor:${visitorHash}` },
      {
        $setOnInsert: {
          day,
          kind: 'visitor',
          expiresAt: new Date(now.getTime() + KEEP_MARKERS_MS),
        },
      },
      { upsert: true },
    );
    isNew = res.upsertedCount === 1;
  } catch (err) {
    // Two first views racing: the other one inserted the marker and counts the visitor.
    if (err.code !== DUPLICATE_KEY) throw err;
  }

  await Promise.all([
    inc(`${day}:total`, { views: 1, uniques: isNew ? 1 : 0 }, { day, kind: 'total' }, keep),
    inc(`${day}:page:${path}`, { views: 1 }, { day, kind: 'page', key: path }, keep),
    referrerHost &&
      inc(
        `${day}:ref:${referrerHost}`,
        { views: 1 },
        { day, kind: 'ref', key: referrerHost },
        keep,
      ),
    VisitLog.create({
      ...details,
      visitorId: visitorHash.slice(0, 8),
      at: now,
      path,
      referrerHost,
      expiresAt: keep,
    }),
  ]);
}

/**
 * The newest logged page views, newest first.
 * @param {{ limit?: number }} [options]
 */
export async function listRecentVisits({ limit = 50 } = {}) {
  const rows = await VisitLog.find({}, { expiresAt: 0 }).sort({ at: -1 }).limit(limit).lean();
  return rows.map(({ _id, ...row }) => ({ id: String(_id), ...row }));
}

const top = (kind, since, limit) =>
  Visit.aggregate([
    { $match: { kind, day: { $gte: since } } },
    { $group: { _id: '$key', views: { $sum: '$views' } } },
    { $sort: { views: -1, _id: 1 } },
    { $limit: limit },
  ]);

/**
 * Visit numbers from `since` (a "YYYY-MM-DD" UTC day) onwards: per-day totals, plus the most
 * viewed pages and the most common referring sites over the whole range.
 * @param {{ since: string, limit?: number }} params
 */
export async function getVisitStats({ since, limit = 8 }) {
  const [perDay, pages, refs] = await Promise.all([
    Visit.find({ kind: 'total', day: { $gte: since } }, { day: 1, views: 1, uniques: 1 }).lean(),
    top('page', since, limit),
    top('ref', since, limit),
  ]);
  return {
    perDay: perDay.map((d) => ({ date: d.day, views: d.views, uniques: d.uniques })),
    topPages: pages.map((p) => ({ path: p._id, views: p.views })),
    topReferrers: refs.map((r) => ({ host: r._id, views: r.views })),
  };
}

/** A visit with no activity for this long is over; the next view starts a new one. */
export const VISIT_IDLE_MS = 30 * 60 * 1000;
/** Seen within this long counts as "online now" (the site checks in every minute while visible). */
export const ONLINE_MS = 2 * 60 * 1000;
const MAX_ACTIVE_MS = 12 * 60 * 60 * 1000;
const MAX_PAGES = 50;

/**
 * Add one page view to a visit, creating the visit on its first view. `first` holds what is
 * fixed for the whole visit (how they arrived and who they are); it is ignored after that.
 * A visit id seen again after `VISIT_IDLE_MS` of silence is not reopened.
 * @param {{ id: string, path: string, first: object, now?: Date }} view
 */
export async function recordSessionView({ id, path, first, now = new Date() }) {
  const idleSince = new Date(now.getTime() - VISIT_IDLE_MS);
  try {
    await VisitSession.updateOne(
      { _id: id, lastSeenAt: { $gte: idleSince } },
      {
        $setOnInsert: {
          ...first,
          startedAt: now,
          entryPath: path,
          expiresAt: new Date(now.getTime() + KEEP_COUNTERS_MS),
        },
        $set: { lastSeenAt: now, lastPath: path },
        $inc: { views: 1 },
        $push: { pages: { $each: [path], $slice: -MAX_PAGES } },
      },
      { upsert: true },
    );
  } catch (err) {
    // The id exists but went idle: the upsert collided with it. Leave the old visit alone.
    if (err.code !== DUPLICATE_KEY) throw err;
  }
}

/**
 * The browser checking in: still here, and visible for `activeMs` in total so far. The total
 * only ever grows (a late or repeated check-in cannot shrink it) and is capped at 12 hours.
 * @param {{ id: string, activeMs: number, now?: Date }} ping
 * @returns {Promise<boolean>} false when there is no such live visit
 */
export async function recordSessionPing({ id, activeMs, now = new Date() }) {
  const idleSince = new Date(now.getTime() - VISIT_IDLE_MS);
  const res = await VisitSession.updateOne(
    { _id: id, lastSeenAt: { $gte: idleSince } },
    { $set: { lastSeenAt: now }, $max: { activeMs: Math.min(activeMs, MAX_ACTIVE_MS) } },
  );
  return res.matchedCount === 1;
}

const sessionRow = ({ _id, expiresAt: _e, ...row }) => ({ id: _id, ...row });

/** Visits seen in the last two minutes, most recent first. */
export async function listOnlineSessions({ now = new Date(), limit = 100 } = {}) {
  const rows = await VisitSession.find({
    lastSeenAt: { $gte: new Date(now.getTime() - ONLINE_MS) },
  })
    .sort({ lastSeenAt: -1 })
    .limit(limit)
    .lean();
  return rows.map(sessionRow);
}

/** The newest visits, newest first. */
export async function listRecentSessions({ limit = 50 } = {}) {
  const rows = await VisitSession.find().sort({ startedAt: -1 }).limit(limit).lean();
  return rows.map(sessionRow);
}

/**
 * Where visits came from since `since`, and how engaged they were: by category, by named
 * source, by campaign, plus average time, average pages and the share that saw one page only.
 * @param {{ since: Date, limit?: number }} params
 */
export async function getSessionStats({ since, limit = 8 }) {
  const match = { $match: { startedAt: { $gte: since } } };
  /** @param {unknown} key @returns {import('mongoose').PipelineStage.FacetPipelineStage[]} */
  const count = (key) => [
    { $group: { _id: key, visits: { $sum: 1 } } },
    { $sort: { visits: /** @type {const} */ (-1), _id: /** @type {const} */ (1) } },
    { $limit: limit },
  ];
  const [result] = await VisitSession.aggregate([
    match,
    {
      $facet: {
        bySource: count('$source'),
        byName: [
          { $match: { sourceName: { $ne: null } } },
          ...count({ source: '$source', name: '$sourceName' }),
        ],
        byCampaign: [
          { $match: { 'utm.source': { $ne: null } } },
          ...count({ source: '$utm.source', medium: '$utm.medium', campaign: '$utm.campaign' }),
        ],
        totals: [
          {
            $group: {
              _id: null,
              visits: { $sum: 1 },
              activeMs: { $sum: '$activeMs' },
              views: { $sum: '$views' },
              bounces: { $sum: { $cond: [{ $lte: ['$views', 1] }, 1, 0] } },
            },
          },
        ],
      },
    },
  ]);
  const t = result.totals[0] ?? { visits: 0, activeMs: 0, views: 0, bounces: 0 };
  return {
    visits: t.visits,
    avgActiveMs: t.visits ? Math.round(t.activeMs / t.visits) : 0,
    avgViews: t.visits ? Math.round((t.views / t.visits) * 10) / 10 : 0,
    bounceRate: t.visits ? Math.round((t.bounces / t.visits) * 100) : 0,
    bySource: result.bySource.map((r) => ({ label: r._id, visits: r.visits })),
    bySourceName: result.byName.map((r) => ({
      label: `${r._id.source} · ${r._id.name}`,
      visits: r.visits,
    })),
    byCampaign: result.byCampaign.map((r) => ({
      label: [r._id.source, r._id.medium, r._id.campaign].filter(Boolean).join(' / '),
      visits: r.visits,
    })),
  };
}
