import { SESSION_COOKIE, clearOptions, sessionCookieOptions } from '../auth/cookies.js';
import { parseCookies } from '../auth/crypto.js';
import { loadSession, resolveRepoAccess } from '../auth/session.js';
import { isAdminEmail } from '../store/index.js';
import { authEnabled as envAuthEnabled, env } from '../config/env.js';
import { logger } from '../config/logger.js';

/**
 * Work out who is asking, once per request, and leave the answer in `res.locals.access`:
 * `{ user, repoIds, demoRepos, truncated, degraded, rateKey }`. Logged-out visitors (and anyone
 * whose session is missing, expired, forged or revoked) get no repositories of their own, so
 * they can read only the public demo repositories. Every failure path ends in that state.
 * @param {{ demoRepos?: string[], authEnabled?: boolean, secureCookies?: boolean }} [options]
 * @returns {import('express').RequestHandler}
 */
export function createAccessMiddleware({
  demoRepos = env.PUBLIC_DEMO_REPOS,
  authEnabled = envAuthEnabled,
  secureCookies,
} = {}) {
  return async (req, res, next) => {
    const access = {
      user: null,
      repoIds: [],
      truncated: false,
      degraded: false,
      demoRepos,
      // Visitors share one limit per address; signed-in users get their own.
      rateKey: `ip:${req.ip}`,
    };
    res.locals.access = access;

    const raw = authEnabled ? parseCookies(req.headers.cookie)[SESSION_COOKIE] : undefined;
    if (raw) {
      try {
        const session = await loadSession(raw);
        if (session) {
          const repoAccess = await resolveRepoAccess(session);
          if (repoAccess.revoked) {
            res.clearCookie(
              SESSION_COOKIE,
              clearOptions(sessionCookieOptions({ secure: secureCookies })),
            );
          } else {
            access.user = {
              id: session.userId,
              login: session.login,
              avatarUrl: session.avatarUrl ?? null,
              // Re-checked on every request, so removing an email from the list takes effect at once.
              isAdmin: await isAdminEmail(session.adminEmail),
            };
            access.repoIds = repoAccess.repoIds;
            access.truncated = repoAccess.truncated;
            access.degraded = repoAccess.degraded;
            access.rateKey = `user:${session.userId}`;
          }
        }
      } catch (err) {
        logger.warn({ err }, 'could not load session; treating the request as logged out');
      }
    }
    next();
  };
}
