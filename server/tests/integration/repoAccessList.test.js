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

  it('stops at 1,000 repositories and says it was cut', async () => {
    gh()
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: [{ id: 1 }] });
    for (let page = 1; page <= 10; page++) {
      gh()
        .get('/user/installations/1/repositories')
        .query({ per_page: '100', page: String(page) })
        .reply(200, { repositories: repos(page * 1000, 100) });
    }
    const { repoIds, truncated } = await fetchAccessibleRepoIds('tok');
    expect(repoIds).toHaveLength(1000);
    expect(truncated).toBe(true);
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
