import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { createSession, deleteSession, findSession, saveSessionAccess } from '../store/index.js';
import {
  decryptToken,
  encryptToken,
  hashSessionId,
  isSessionIdShape,
  newSessionId,
} from './crypto.js';
import { GithubAuthError, fetchAccessibleRepoIds } from './github.js';

/** GitHub App user tokens last 8 hours by default; a session never outlives its token. */
export const MAX_SESSION_MS = 8 * 60 * 60 * 1000;
/** How long the list of repositories a user can reach is trusted before asking GitHub again. */
export const ACCESS_TTL_MS = 5 * 60 * 1000;
/**
 * After GitHub fails (anything but a rejected token), how long to wait before asking it again.
 * Without this, a rate-limited user would ask GitHub on every request and stay rate-limited.
 */
export const DEGRADED_BACKOFF_MS = 30 * 1000;

/**
 * Session id -> time (ms) before which GitHub is not asked again. Kept in this process, not on
 * the session, so a failed refresh is never saved where it could later be read back as a
 * fresh, successful and empty list (which would hide the "access degraded" notice). After a
 * restart, or on another instance, the worst case is one early retry.
 */
const degradedUntil = new Map();
/** Session id -> the refresh in flight, so a page's parallel requests share one GitHub check. */
const inFlight = new Map();

/** The fail-closed answer: no repositories, and the UI shows its "access degraded" notice. */
const degraded = () => ({ repoIds: [], truncated: false, degraded: true, revoked: false });

/** Start the backoff for one session, and drop expired entries so the map cannot only grow. */
function backOff(sessionId, now) {
  const t = now.getTime();
  for (const [id, until] of degradedUntil) if (until <= t) degradedUntil.delete(id);
  degradedUntil.set(sessionId, t + DEGRADED_BACKOFF_MS);
}

/**
 * Create a session for a freshly authenticated user.
 * @returns {Promise<{ id: string, expiresAt: Date }>} `id` goes in the cookie; only its hash is stored
 */
export async function startSession(
  { user, accessToken, expiresInSec, adminEmail = null },
  now = new Date(),
) {
  const lifetime = Math.min(MAX_SESSION_MS, expiresInSec ? expiresInSec * 1000 : MAX_SESSION_MS);
  const expiresAt = new Date(now.getTime() + lifetime);
  const id = newSessionId();
  await createSession({
    _id: hashSessionId(id),
    userId: user.id,
    login: user.login,
    avatarUrl: user.avatarUrl,
    ...(adminEmail ? { adminEmail } : {}),
    token: encryptToken(accessToken, env.SESSION_SECRET),
    expiresAt,
  });
  return { id, expiresAt };
}

/** Delete the session behind a cookie value (a no-op for anything malformed or unknown). */
export async function endSession(rawId) {
  if (isSessionIdShape(rawId)) await deleteSession(hashSessionId(rawId));
}

/** @returns {Promise<object|null>} the live session for a cookie value, or null */
export async function loadSession(rawId) {
  if (!isSessionIdShape(rawId)) return null;
  return findSession(hashSessionId(rawId));
}

/**
 * Which repositories this session's user can access, refreshed from GitHub at most every
 * 5 minutes. Fails closed: if GitHub cannot be asked, the answer is "none" (demo data only),
 * never the old list, and GitHub is left alone for 30 seconds before the next try (still
 * "none", still `degraded`, in the meantime). A rejected token or an undecryptable one ends
 * the session.
 * @returns {Promise<{ repoIds: number[], truncated: boolean, degraded: boolean, revoked: boolean }>}
 */
export async function resolveRepoAccess(session, now = new Date()) {
  const fresh =
    session.accessFetchedAt &&
    now.getTime() - new Date(session.accessFetchedAt).getTime() < ACCESS_TTL_MS;
  if (fresh) {
    return {
      repoIds: session.repoIds,
      truncated: session.accessTruncated,
      degraded: false,
      revoked: false,
    };
  }
  const retryAt = degradedUntil.get(session.id);
  if (retryAt !== undefined) {
    if (now.getTime() < retryAt) return degraded();
    degradedUntil.delete(session.id);
  }

  let pending = inFlight.get(session.id);
  if (!pending) {
    pending = refreshRepoAccess(session, now).finally(() => inFlight.delete(session.id));
    inFlight.set(session.id, pending);
  }
  return pending;
}

/** Ask GitHub for the session's repositories and save them; see resolveRepoAccess. */
async function refreshRepoAccess(session, now) {
  const revoke = async () => {
    await deleteSession(session.id);
    return { repoIds: [], truncated: false, degraded: false, revoked: true };
  };

  let token;
  try {
    token = decryptToken(session.token, env.SESSION_SECRET);
  } catch {
    return revoke(); // SESSION_SECRET changed or the value was tampered with: sign in again
  }

  try {
    const { repoIds, truncated } = await fetchAccessibleRepoIds(token);
    await saveSessionAccess(session.id, { repoIds, truncated });
    return { repoIds, truncated, degraded: false, revoked: false };
  } catch (err) {
    if (err instanceof GithubAuthError && err.code === 'TOKEN_REJECTED') return revoke();
    logger.warn({ code: err.code, userId: session.userId }, 'could not refresh repository access');
    backOff(session.id, now);
    return degraded();
  }
}
