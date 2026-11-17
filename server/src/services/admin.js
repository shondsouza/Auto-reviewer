import { countInstallations, getAdminReviewStats, getDayUsage } from '../store/index.js';
import { env } from '../config/env.js';
import { helpfulOf } from './dashboard.js';

const DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;

/** True when this signed-in user is listed in ADMIN_GITHUB_LOGINS. */
export const isAdmin = (user, admins = env.ADMIN_GITHUB_LOGINS) =>
  Boolean(user) && admins.includes(String(user.login).toLowerCase());

/**
 * Operator numbers: installs, activity per day, quota used today, helpful rate. Aggregates only:
 * no repository names, file paths or comment text.
 * @param {Date} [now] injectable for tests
 */
export async function getAdminStats(now = new Date()) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const days = Array.from({ length: DAYS }, (_, i) =>
    new Date(today - (DAYS - 1 - i) * DAY_MS).toISOString().slice(0, 10),
  );
  const [installs, reviews, usage] = await Promise.all([
    countInstallations(),
    getAdminReviewStats({ since: new Date(`${days[0]}T00:00:00.000Z`) }),
    getDayUsage(now),
  ]);
  const perDay = new Map(reviews.perDay.map((d) => [d.date, d]));
  return {
    installations: { ever: installs.total, current: installs.active },
    activeInstallations: reviews.activeInstallations,
    perDay: days.map((date) => ({
      date,
      prs: perDay.get(date)?.prs ?? 0,
      files: perDay.get(date)?.files ?? 0,
    })),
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
