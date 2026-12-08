import { env } from '../config/env.js';

const API = 'https://api.github.com';
const MAX_INSTALLATIONS = 20;
const MAX_REPOS = 1000;
const PER_PAGE = 100;

/** A failure talking to GitHub for login. `code` is stable; the message is never shown to users. */
export class GithubAuthError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'GithubAuthError';
    this.code = code;
  }
}

const timeout = () => AbortSignal.timeout(env.GITHUB_TIMEOUT_MS);

/** URL that sends the browser to GitHub's consent screen. */
export function authorizeUrl({ state, redirectUri }) {
  const url = new URL('https://github.com/login/oauth/authorize');
  url.searchParams.set('client_id', env.GITHUB_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', state);
  return url.toString();
}

/**
 * Trade the one-time `code` for the user's access token.
 * @returns {Promise<{ accessToken: string, expiresInSec: number|null }>}
 */
export async function exchangeCode({ code, redirectUri }) {
  let res;
  try {
    res = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'AutoReviewer',
      },
      body: JSON.stringify({
        client_id: env.GITHUB_CLIENT_ID,
        client_secret: env.GITHUB_CLIENT_SECRET,
        code,
        redirect_uri: redirectUri,
      }),
      signal: timeout(),
    });
  } catch (err) {
    throw new GithubAuthError('UNREACHABLE', `token exchange failed: ${err.name}`);
  }
  const body = await res.json().catch(() => null);
  if (!res.ok || !body || body.error || typeof body.access_token !== 'string') {
    throw new GithubAuthError(
      'EXCHANGE_FAILED',
      `token exchange rejected: ${body?.error ?? res.status}`,
    );
  }
  return {
    accessToken: body.access_token,
    expiresInSec: Number.isFinite(body.expires_in) ? Number(body.expires_in) : null,
  };
}

/**
 * GET an API path with the user's token and return the response once its status is checked.
 * Callers that need headers (the pagination Link) use this; everything else uses `get`.
 * @returns {Promise<Response>}
 */
async function request(token, path) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'AutoReviewer',
      },
      signal: timeout(),
    });
  } catch (err) {
    throw new GithubAuthError('UNREACHABLE', `GET ${path} failed: ${err.name}`);
  }
  if (res.status === 401)
    throw new GithubAuthError('TOKEN_REJECTED', 'GitHub rejected the user token');
  if (!res.ok) throw new GithubAuthError('GITHUB_ERROR', `GET ${path} answered ${res.status}`);
  return res;
}

async function get(token, path) {
  return (await request(token, path)).json();
}

/** True when GitHub's Link header says there is a further page (`rel="next"`). */
const hasNextPage = (res) => /\brel="next"/.test(res.headers.get('link') ?? '');

/** @returns {Promise<{ id: number, login: string, avatarUrl: string|null }>} */
export async function fetchUser(token) {
  const u = await get(token, '/user');
  if (!Number.isInteger(u?.id) || typeof u?.login !== 'string') {
    throw new GithubAuthError('GITHUB_ERROR', 'unexpected /user response');
  }
  return {
    id: u.id,
    login: u.login,
    avatarUrl: typeof u.avatar_url === 'string' ? u.avatar_url : null,
  };
}

/**
 * The user's verified email addresses, lower-cased, used only to check the admin list at sign-in.
 * Needs the GitHub App's "Email addresses: read" account permission. Never fails a login: any
 * error (permission not granted, GitHub down) returns [], which simply means "not an admin".
 * @returns {Promise<string[]>}
 */
export async function fetchVerifiedEmails(token) {
  try {
    const list = await get(token, '/user/emails');
    if (!Array.isArray(list)) return [];
    return list
      .filter((e) => e?.verified === true && typeof e.email === 'string')
      .map((e) => e.email.trim().toLowerCase());
  } catch {
    return [];
  }
}

/**
 * The ids of every repository this user can access through installations of this App.
 * GitHub filters by the user's own permissions, which is why this (and not "the installation
 * id") is what review access is based on: an organisation member may be able to reach an
 * installation without being able to open every private repository in it.
 * Bounded: at most 20 installations and 1,000 repositories; `truncated` says if that cut anything.
 * @returns {Promise<{ repoIds: number[], truncated: boolean }>}
 */
export async function fetchAccessibleRepoIds(token) {
  const { installations = [] } = await get(token, `/user/installations?per_page=${PER_PAGE}`);
  let truncated = installations.length > MAX_INSTALLATIONS;

  const ids = new Set();
  const maxPages = Math.ceil(MAX_REPOS / PER_PAGE);
  scan: for (const inst of installations.slice(0, MAX_INSTALLATIONS)) {
    for (let page = 1; page <= maxPages; page++) {
      const res = await request(
        token,
        `/user/installations/${inst.id}/repositories?per_page=${PER_PAGE}&page=${page}`,
      );
      const { repositories = [] } = await res.json();
      for (const r of repositories) if (Number.isInteger(r.id)) ids.add(r.id);
      // Over the cap means something was cut; exactly at it does not (1,000 can be the whole
      // list), so one more installation may be read just to find out.
      if (ids.size > MAX_REPOS) {
        truncated = true;
        break scan;
      }
      if (repositories.length < PER_PAGE) break;
      // A full last page says nothing about whether more exist: ask the Link header instead,
      // so an installation with exactly 1,000 repositories is not flagged as cut.
      if (page === maxPages && hasNextPage(res)) {
        truncated = true;
        break scan;
      }
    }
  }
  return { repoIds: [...ids].slice(0, MAX_REPOS), truncated };
}
