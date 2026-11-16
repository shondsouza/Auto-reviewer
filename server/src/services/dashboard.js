import { findReviewById, findReviews, getReviewStats } from '../store/index.js';

const SEVERITIES = ['critical', 'warning', 'info'];
const CATEGORIES = ['bug', 'security', 'error-handling', 'logic', 'performance'];
const DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const zeroed = (keys, counts) => Object.fromEntries(keys.map((k) => [k, counts[k] ?? 0]));

function toListItem(r) {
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
  };
}

/**
 * One page of reviews for the dashboard table.
 * @param {{ page: number, limit: number, repo?: string, severity?: string }} query already validated
 * @returns {Promise<{ data: object[], pagination: { page: number, limit: number, total: number, totalPages: number } }>}
 */
export async function listReviews(query) {
  const { items, total } = await findReviews(query);
  return {
    data: items.map(toListItem),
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
 * @returns {Promise<object|null>} null when no such review exists
 */
export async function getReview(id) {
  const r = await findReviewById(id);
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
  };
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
 * @param {Date} [now] injectable for tests
 * @returns {Promise<object>}
 */
export async function getStats(now = new Date()) {
  const days = lastDays(now);
  const stats = await getReviewStats({ since: new Date(`${days[0]}T00:00:00.000Z`) });
  const perDay = new Map(stats.perDay.map((d) => [d.date, d.count]));
  const bySeverity = zeroed(SEVERITIES, stats.bySeverity);
  return {
    totals: {
      reviews: stats.reviews,
      comments: Object.values(bySeverity).reduce((a, b) => a + b, 0),
      repos: stats.repos.length,
    },
    bySeverity,
    byCategory: zeroed(CATEGORIES, stats.byCategory),
    reviewsPerDay: days.map((date) => ({ date, count: perDay.get(date) ?? 0 })),
    repos: stats.repos,
  };
}
