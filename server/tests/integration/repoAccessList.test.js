import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { GithubAuthError, fetchAccessibleRepoIds, exchangeCode } from '../../src/auth/github.js';

const gh = () => nock('https://api.github.com');
const repos = (from, n) => Array.from({ length: n }, (_, i) => ({ id: from + i }));

describe('fetchAccessibleRepoIds', () => {
  it('collects the repositories of every installation the user can reach', async () => {
    gh()
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: [{ id: 1 }, { id: 2 }] });
    gh()
      .get('/user/installations/1/repositories')
      .query(true)
      .reply(200, { repositories: repos(10, 2) });
    gh()
      .get('/user/installations/2/repositories')
      .query(true)
      .reply(200, { repositories: repos(20, 1) });
    expect(await fetchAccessibleRepoIds('tok')).toEqual({
      repoIds: [10, 11, 20],
      truncated: false,
    });
  });

  it('sends the user token, and no installation token', async () => {
    gh()
      .get('/user/installations')
      .matchHeader('authorization', 'Bearer user-tok')
      .query(true)
      .reply(200, { installations: [] });
    expect(await fetchAccessibleRepoIds('user-tok')).toEqual({ repoIds: [], truncated: false });
  });

  it('follows pagination', async () => {
    gh()
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: [{ id: 1 }] });
    gh()
      .get('/user/installations/1/repositories')
      .query({ per_page: '100', page: '1' })
      .reply(200, { repositories: repos(1, 100) });
    gh()
      .get('/user/installations/1/repositories')
      .query({ per_page: '100', page: '2' })
      .reply(200, { repositories: repos(101, 5) });
    const { repoIds, truncated } = await fetchAccessibleRepoIds('tok');
    expect(repoIds).toHaveLength(105);
    expect(truncated).toBe(false);
  });

  // GitHub sends a Link header with rel="next" on every page that has a further page.
  const link = (inst, page) => ({
    Link: `<https://api.github.com/user/installations/${inst}/repositories?per_page=100&page=${page + 1}>; rel="next"`,
  });
  /** Mock `n` repositories for installation `inst`, paged as GitHub would (Link included). */
  const mockRepos = (inst, n) => {
    const pages = Math.max(1, Math.ceil(n / 100));
    for (let page = 1; page <= Math.min(pages, 10); page++) {
      const count = Math.min(100, n - (page - 1) * 100);
      gh()
        .get(`/user/installations/${inst}/repositories`)
        .query({ per_page: '100', page: String(page) })
        .reply(
          200,
          { repositories: repos(inst * 10_000 + page * 100, count) },
          {
            ...(page < pages ? link(inst, page) : {}),
          },
        );
    }
  };
  const mockInstallations = (...ids) =>
    gh()
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: ids.map((id) => ({ id })) });

  it('stops at 1,000 repositories and says it was cut when there are more (1,001)', async () => {
    mockInstallations(1);
    mockRepos(1, 1001); // page 11 is never asked for: page 10's Link says it exists
    const { repoIds, truncated } = await fetchAccessibleRepoIds('tok');
    expect(repoIds).toHaveLength(1000);
    expect(truncated).toBe(true);
    expect(nock.isDone()).toBe(true);
  });

  it('does not call exactly 1,000 repositories cut', async () => {
    mockInstallations(1);
    mockRepos(1, 1000);
    const { repoIds, truncated } = await fetchAccessibleRepoIds('tok');
    expect(repoIds).toHaveLength(1000);
    expect(truncated).toBe(false);
  });

  it('across installations, flags 1,001 as cut but not 1,000 plus an empty installation', async () => {
    mockInstallations(1, 2);
    mockRepos(1, 1000);
    mockRepos(2, 1);
    expect(await fetchAccessibleRepoIds('tok')).toMatchObject({ truncated: true });

    mockInstallations(1, 2);
    mockRepos(1, 1000);
    mockRepos(2, 0);
    const { repoIds, truncated } = await fetchAccessibleRepoIds('tok');
    expect(repoIds).toHaveLength(1000);
    expect(truncated).toBe(false);
  });

  it('reports a rejected token distinctly from other failures', async () => {
    gh().get('/user/installations').query(true).reply(401, {});
    await expect(fetchAccessibleRepoIds('tok')).rejects.toMatchObject({
      name: 'GithubAuthError',
      code: 'TOKEN_REJECTED',
    });
    gh().get('/user/installations').query(true).reply(500, {});
    await expect(fetchAccessibleRepoIds('tok')).rejects.toMatchObject({ code: 'GITHUB_ERROR' });
  });

  it('ignores malformed entries instead of trusting the response shape', async () => {
    gh()
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: [{ id: 1 }] });
    gh()
      .get('/user/installations/1/repositories')
      .query(true)
      .reply(200, { repositories: [{ id: 5 }, { id: 'x' }, {}, null].filter(Boolean) });
    expect((await fetchAccessibleRepoIds('tok')).repoIds).toEqual([5]);
  });
});

describe('exchangeCode', () => {
  it('returns the token and its lifetime', async () => {
    nock('https://github.com')
      .post('/login/oauth/access_token')
      .reply(200, { access_token: 'gho_x', expires_in: 28800 });
    expect(
      await exchangeCode({ code: 'c', redirectUri: 'http://localhost:5173/auth/callback' }),
    ).toEqual({ accessToken: 'gho_x', expiresInSec: 28800 });
  });

  it('rejects an error reply even when HTTP says 200 (GitHub does that)', async () => {
    nock('https://github.com')
      .post('/login/oauth/access_token')
      .reply(200, { error: 'bad_verification_code' });
    await expect(exchangeCode({ code: 'c', redirectUri: 'x' })).rejects.toBeInstanceOf(
      GithubAuthError,
    );
  });
});
