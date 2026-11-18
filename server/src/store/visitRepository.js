import { randomBytes } from 'node:crypto';
import { utcDay } from './usageRepository.js';
import { VisitLog } from './visitLogModel.js';
import { Visit } from './visitModel.js';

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
