import { SESSION_COOKIE } from '../../src/auth/cookies.js';
import { startSession } from '../../src/auth/session.js';
import { saveSessionAccess } from '../../src/store/index.js';

/**
 * Create a signed-in user without going through GitHub, with a fresh (cached) list of the
 * repositories they can access, so no GitHub call happens unless the test ages the cache.
 * @returns {Promise<{ cookie: string, sessionId: string }>} `cookie` is a ready-made Cookie header
 */
export async function loginAs({
  userId = 42,
  login = 'octocat',
  repoIds = [],
  adminEmail = null,
} = {}) {
  const { id } = await startSession({
    user: { id: userId, login, avatarUrl: `https://avatars.githubusercontent.com/u/${userId}` },
    accessToken: `gho_test_token_${userId}`,
    expiresInSec: 28800,
    adminEmail,
  });
  await saveSessionAccess(
    // saveSessionAccess is keyed by the hashed id
    (await import('../../src/auth/crypto.js')).hashSessionId(id),
    { repoIds, truncated: false },
  );
  return { cookie: `${SESSION_COOKIE}=${id}`, sessionId: id };
}
