import {
  countInstallations,
  getAdminReviewStats,
  getDayUsage,
  getSessionStats,
  getVisitStats,
  listOnlineSessions,
  listRecentSessions,
  listRecentVisits,
} from '../store/index.js';
import { env } from '../config/env.js';
import { helpfulOf } from './dashboard.js';

const DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * True when this signed-in user's verified GitHub email is on the admin list in the database
 * (the access middleware works that out per request; see routes/access.js).
 */
export const isAdmin = (user) => user?.isAdmin === true;

/**
 * Operator numbers: installs, activity per day, quota used today, helpful rate and site visits.
 * Review numbers are aggregates only: no repository names, file paths or comment text. Site
 * visits also include the 50 newest page views and visits in detail, who is online now, and
 * where the last 7 days of visits came from. "Visitors" over several days
 * is a sum of daily uniques: hashes change every day, so one person on two days counts twice.
 * @param {Date} [now] injectable for tests
 */
export async function getAdminStats(now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Array.from({ length: DAYS }, (_, i) =>
    new Date(today - (DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
  const [installs, reviews, usage, visits, recentVisits, online, sessions, engagement] =
    await Promise.all([
      countInstallations(),
      getAdminReviewStats({ since: new Date(`${days[0]}T00:00:00.000Z`) }),
      getDayUsage(now),
      getVisitStats({ since: days[0] }),
      listRecentVisits({ limit: 50 }),
      listOnlineSessions({ now }),
      listRecentSessions({ limit: 50 }),
      getSessionStats({ since: new Date(now.getTime() - 7 * DAY_MS) }),
    ]);
  const perDay = new Map(reviews.perDay.map((d) => [d.date, d]));
  const visitsPerDay = new Map(visits.perDay.map((d) => [d.date, d]));
  const rows = days.map((date) => ({
    date,
    prs: perDay.get(date)?.prs ?? 0,
    files: perDay.get(date)?.files ?? 0,
    views: visitsPerDay.get(date)?.views ?? 0,
    visitors: visitsPerDay.get(date)?.uniques ?? 0,
  }));
  const sum = (list, field) => list.reduce((n, d) => n + d[field], 0);
  const lastWeek = rows.slice(-7);
  return {
    installations: { ever: installs.total, current: installs.active },
    activeInstallations: reviews.activeInstallations,
    perDay: rows,
    visitors: {
      today: { views: rows.at(-1).views, visitors: rows.at(-1).visitors },
      last7Days: { views: sum(lastWeek, 'views'), visitors: sum(lastWeek, 'visitors') },
      topPages: visits.topPages,
      topReferrers: visits.topReferrers,
      recent: recentVisits,
      // Visits (one browser tab each) rather than single page views.
      online,
      sessions,
      last7DaysVisits: engagement,
    },
    quotaToday: {
      tokens: usage.tokens,
      tokenCap: env.DAILY_GROQ_TOKENS,
      installationsActive: usage.installations,
      files: usage.files,
      filesPerInstallationCap: env.DAILY_FILES_PER_INSTALLATION,
    },
    helpful: helpfulOf(reviews.votes),
  };
}
