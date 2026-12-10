import { env } from '../config/env.js';

const PROD = env.NODE_ENV === 'production';

/** In production the `__Host-` prefix makes browsers refuse the cookie unless it is Secure, Path=/ and has no Domain. */
export const SESSION_COOKIE = PROD ? '__Host-session' : 'session';
export const STATE_COOKIE = 'oauth_state';

/** Always HttpOnly (no script can read it) and SameSite=Lax (not sent on cross-site POSTs or subrequests). */
/** @param {{ secure?: boolean, expiresAt?: Date }} options */
export const sessionCookieOptions = ({ secure = PROD, expiresAt }) => ({
  httpOnly: true,
  secure,
  sameSite: /** @type {const} */ ('lax'),
  path: '/',
  expires: expiresAt,
});

/** Short-lived, scoped to /auth, sent back only on the login redirect from GitHub. */
export const stateCookieOptions = ({ secure = PROD }) => ({
  httpOnly: true,
  secure,
  sameSite: /** @type {const} */ ('lax'),
  path: '/auth',
  maxAge: 10 * 60 * 1000,
});

/** Attributes must match the ones used to set a cookie, or browsers keep the original. */
export const clearOptions = (options) => ({ ...options, expires: new Date(0), maxAge: undefined });
