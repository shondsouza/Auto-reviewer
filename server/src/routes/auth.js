import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import {
  SESSION_COOKIE,
  STATE_COOKIE,
  clearOptions,
  sessionCookieOptions,
  stateCookieOptions,
} from '../auth/cookies.js';
import { parseCookies, safeEqual, safeReturnTo, sign, unsign } from '../auth/crypto.js';
import { authorizeUrl, exchangeCode, fetchUser, fetchVerifiedEmails } from '../auth/github.js';
import { endSession, startSession } from '../auth/session.js';
import { authEnabled as envAuthEnabled, env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { findAdminEmail } from '../store/index.js';
import { errorBody } from './middleware.js';

const STATE_SEP = '|';

/**
 * Login, callback and logout. The browser only ever talks to the dashboard's own origin (the
 * hosting layer forwards /auth/* here), so every cookie set below is first-party.
 * @param {{ authEnabled?: boolean, secureCookies?: boolean }} [options]
 * @returns {import('express').Router}
 */
export function createAuthRouter({ authEnabled = envAuthEnabled, secureCookies } = {}) {
  const router = Router();
  const origin = env.CLIENT_ORIGIN.replace(/\/$/, '');
  const redirectUri = `${origin}/auth/callback`;
  const stateOptions = stateCookieOptions({ secure: secureCookies });

  router.use((_req, res, next) => {
    if (authEnabled) return next();
    return res.status(503).json(errorBody('AUTH_DISABLED', 'Sign-in is not available right now'));
  });

  // 1. Remember a random `state` in a cookie that only this browser has, then send the user to GitHub.
  router.get('/login', (req, res) => {
    const state = randomBytes(24).toString('base64url');
    const returnTo = safeReturnTo(req.query.returnTo);
    res.cookie(
      STATE_COOKIE,
      sign(
        `${state}${STATE_SEP}${Buffer.from(returnTo).toString('base64url')}`,
        env.SESSION_SECRET,
      ),
      stateOptions,
    );
    res.redirect(authorizeUrl({ state, redirectUri }));
  });

  // 2. GitHub sends the user back with ?code&state. Only a callback carrying the state this
  //    browser was given (login CSRF defence) may create a session.
  router.get('/callback', async (req, res) => {
    const saved = unsign(parseCookies(req.headers.cookie)[STATE_COOKIE], env.SESSION_SECRET);
    res.clearCookie(STATE_COOKIE, clearOptions(stateOptions)); // single use, whatever happens next
    const [state, encodedReturnTo = ''] = (saved ?? '').split(STATE_SEP);
    const { code, state: returned, error } = req.query;

    if (typeof returned !== 'string' || !state || !safeEqual(state, returned)) {
      logger.warn('login rejected: state missing or mismatched');
      return res.redirect('/?login=failed');
    }
    if (error || typeof code !== 'string' || code.length === 0) {
      return res.redirect('/?login=cancelled');
    }

    try {
      const { accessToken, expiresInSec } = await exchangeCode({ code, redirectUri });
      const user = await fetchUser(accessToken);
      // Only a match against the admin list is kept; the email addresses themselves are not.
      const adminEmail = await findAdminEmail(await fetchVerifiedEmails(accessToken));
      const { id, expiresAt } = await startSession({ user, accessToken, expiresInSec, adminEmail });
      // Signing in again replaces the old session instead of leaving it alive until it expires.
      await endSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]).catch(() => {});
      res.cookie(SESSION_COOKIE, id, sessionCookieOptions({ secure: secureCookies, expiresAt }));
      return res.redirect(safeReturnTo(Buffer.from(encodedReturnTo, 'base64url').toString('utf8')));
    } catch (err) {
      logger.warn({ code: err.code }, 'login failed');
      return res.redirect('/?login=failed');
    }
  });

  // 3. Logout deletes the server-side session, so the cookie is dead even if someone kept a copy.
  //    POST only, and a cross-site Origin is refused as a second line behind SameSite=Lax.
  router.post('/logout', async (req, res) => {
    const from = req.get('origin');
    if (from && from !== origin) {
      return res.status(403).json(errorBody('FORBIDDEN', 'Cross-site request refused'));
    }
    try {
      await endSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
    } catch (err) {
      logger.warn({ err }, 'could not delete session on logout');
    }
    res.clearCookie(SESSION_COOKIE, clearOptions(sessionCookieOptions({ secure: secureCookies })));
    return res.status(204).end();
  });

  return router;
}
