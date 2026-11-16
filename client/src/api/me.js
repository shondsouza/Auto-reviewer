import { apiGet } from './client.js';

/**
 * Who is signed in (or null), and whether sign-in is available at all.
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ authEnabled: boolean, user: { id: number, login: string, avatarUrl: string|null }|null,
 *   repoCount: number, accessTruncated: boolean, accessDegraded: boolean, demoRepos: string[] }>}
 */
export async function fetchMe(signal) {
  return (await apiGet('/api/me', {}, signal)).data;
}

/**
 * End the session on the server. The cookie is cleared by the response.
 * @returns {Promise<void>}
 */
export async function logout() {
  const res = await fetch(new URL('/auth/logout', window.location.origin), { method: 'POST' });
  if (!res.ok) throw new Error(`Sign-out failed (${res.status})`);
}

/** Where the "Sign in with GitHub" button goes: back to the page the visitor is on afterwards. */
export function loginUrl(returnTo) {
  return `/auth/login?returnTo=${encodeURIComponent(returnTo)}`;
}
