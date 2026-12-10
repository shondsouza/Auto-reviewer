import { CATEGORIES, SEVERITIES } from '../config/constants.js';
import { findReviewById, findReviews, getReviewStats } from '../store/index.js';

/**
 * @typedef {Object} Access who is asking and what they may see.
 * @property {number[]} repoIds repositories the signed-in user can access (empty when logged out)
 * @property {string[]} demoRepos public demo repositories everyone may see
 */

const DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const zeroed = (keys, counts) => Object.fromEntries(keys.map((k) => [k, counts[k] ?? 0]));

/** True when the viewer sees this review only because its repository is a public demo. */
const isDemo = (r, access) =>
  access.demoRepos.includes(r.repoFullName) && !access.repoIds.includes(r.repoId);

/**
 * Signed-in users see only repositories they can reach on GitHub; the public demo is for
 * logged-out visitors. Mixing the demo into a signed-in dashboard showed one person's sandbox
 * pull requests in everyone else's account.
 * @returns {import('../store/index.js').AccessScope}
 */
const scopeOf = (access) => ({
  repoIds: access.repoIds,
  repoNames: access.user ? [] : access.demoRepos,
});

function toListItem(r, access) {
  const severityCounts = zeroed(SEVERITIES, {});
  for (const c of r.comments ?? []) severityCounts[c.severity] += 1;
  return {
    id: r.id,
    repoFullName: r.repoFullName,
    prNumber: r.prNumber,
    prTitle: r.prTitle ?? null,
    prUrl: r.prUrl ?? null,
    author: r.author ?? null,
    headSha: r.headSha,
    status: r.status,
    providers: r.providers ?? [],
    durationMs: r.durationMs ?? 0,
    filesReviewedCount: r.filesReviewed?.length ?? 0,
    filesSkippedCount: r.filesSkipped?.length ?? 0,
    severityCounts,
    createdAt: r.createdAt,
    demo: isDemo(r, access),
  };
}

/**
 * One page of reviews for the dashboard table.
 * @param {{ page: number, limit: number, repo?: string,
 *   severity?: 'critical'|'warning'|'info' }} query already validated
 * @param {Access} access who is asking (see routes/access.js)
 * @returns {Promise<{ data: object[], pagination: { page: number, limit: number, total: number, totalPages: number } }>}
 */
export async function listReviews(query, access) {
  const { items, total } = await findReviews({ ...query, scope: scopeOf(access) });
  return {
    data: items.map((r) => toListItem(r, access)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

/**
 * One review with everything shown on the detail page. Internal fields
 * (installation id, webhook delivery id) are deliberately left out.
 * @param {string} id
 * @param {Access} access who is asking
 * @returns {Promise<object|null>} null when no such review exists or the viewer may not see it
 */
export async function getReview(id, access) {
  const r = await findReviewById(id, scopeOf(access));
  if (!r) return null;
  return {
    id: r.id,
    repoFullName: r.repoFullName,
    prNumber: r.prNumber,
    prTitle: r.prTitle ?? null,
    prUrl: r.prUrl ?? null,
    author: r.author ?? null,
    headSha: r.headSha,
    status: r.status,
    providers: r.providers,
    durationMs: r.durationMs,
    filesReviewed: r.filesReviewed,
    filesSkipped: r.filesSkipped,
    filesFailed: r.filesFailed,
    totalFindings: r.totalFindings,
    comments: r.comments,
    error: r.error ?? null,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    demo: isDemo(r, access),
  };
}

/** 👍 / (👍 + 👎); null until somebody has voted, so the UI never shows a made-up 0%. */
export function helpfulOf({ up, down }) {
  const votes = up + down;
  return { up, down, votes, rate: votes === 0 ? null : up / votes };
}

/** UTC calendar days, oldest first, ending with the day of `now`. */
function lastDays(now) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: DAYS }, (_, i) =>
    new Date(today - (DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
}

/**
 * Totals, issue breakdowns and a zero-filled 30-day series for the dashboard.
 * @param {Access} access who is asking
 * @param {Date} [now] injectable for tests
 * @returns {Promise<object>}
 */
export async function getStats(access, now = new Date()) {
  const days = lastDays(now);
  const stats = await getReviewStats({
    since: new Date(`${days[0]}T00:00:00.000Z`),
    scope: scopeOf(access),
  });
  const perDay = new Map(stats.perDay.map((d) => [d.date, d.count]));
  const bySeverity = zeroed(SEVERITIES, stats.bySeverity);
  return {
    totals: {
      reviews: stats.reviews,
      comments: Object.values(bySeverity).reduce((a, b) => a + b, 0),
      repos: stats.repos.length,
    },
    bySeverity,
    helpful: helpfulOf(stats.votes),
    byCategory: zeroed(CATEGORIES, stats.byCategory),
    reviewsPerDay: days.map((date) => ({ date, count: perDay.get(date) ?? 0 })),
    repos: stats.repos,
  };
}
