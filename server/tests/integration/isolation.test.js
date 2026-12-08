import nock from 'nock';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { hashSessionId } from '../../src/auth/crypto.js';
import { Session } from '../../src/store/sessionModel.js';
import { loginAs } from '../helpers/auth.js';
import { startTestDb } from '../helpers/mongo.js';
import { comment, seedReview } from '../helpers/seed.js';

// Three repositories. Alice can reach A, Bob can reach B, and C is the public demo.
const A = {
  repoId: 101,
  repoFullName: 'alice/private-app',
  owner: 'alice',
  repo: 'private-app',
  installationId: 1,
};
const B = {
  repoId: 202,
  repoFullName: 'bob/secret-api',
  owner: 'bob',
  repo: 'secret-api',
  installationId: 2,
};
const C = {
  repoId: 303,
  repoFullName: 'demo/sandbox',
  owner: 'demo',
  repo: 'sandbox',
  installationId: 3,
};

let db;
let app;
const ids = {};
beforeAll(async () => {
  db = await startTestDb();
  app = createApp({ isDbConnected: () => true, demoRepos: [C.repoFullName] });
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear();
  ids.a = await seedReview({
    ...A,
    prTitle: 'ALICE-SECRET',
    comments: [comment('critical', 'security')],
  });
  ids.b = await seedReview({
    ...B,
    prTitle: 'BOB-SECRET',
    comments: [comment('warning'), comment('warning')],
  });
  ids.c = await seedReview({ ...C, prTitle: 'PUBLIC-DEMO', comments: [comment('info')] });
});

const get = (path, cookie) => {
  const req = request(app).get(path);
  return cookie ? req.set('Cookie', cookie) : req;
};
const titles = (res) => res.body.data.map((r) => r.prTitle).sort();

describe('GET /api/reviews', () => {
  it("shows a signed-in user only their own repositories' reviews, never the demo", async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const bob = await loginAs({ userId: 2, login: 'bob', repoIds: [B.repoId] });
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual(['ALICE-SECRET']);
    expect(titles(await get('/api/reviews', bob.cookie))).toEqual(['BOB-SECRET']);
  });

  it('shows a logged-out visitor only the demo', async () => {
    expect(titles(await get('/api/reviews'))).toEqual(['PUBLIC-DEMO']);
  });

  it('shows a signed-in user with no repositories nothing (not the demo owner’s pull requests)', async () => {
    const nobody = await loginAs({ userId: 3, login: 'carol', repoIds: [] });
    expect(titles(await get('/api/reviews', nobody.cookie))).toEqual([]);
  });

  it('shows nothing at all when there are no demo repositories and no access', async () => {
    const strict = createApp({ isDbConnected: () => true, demoRepos: [] });
    const res = await request(strict).get('/api/reviews');
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.total).toBe(0);
  });

  it("cannot be widened by filtering on someone else's repository (the filter narrows, never widens)", async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const res = await get(`/api/reviews?repo=${B.repoFullName}`, alice.cookie);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.body.pagination.total).toBe(0);
  });

  it('keeps pagination totals scoped too (no count leaks)', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const res = await get('/api/reviews?limit=1', alice.cookie);
    expect(res.body.pagination.total).toBe(1); // hers only, not 3
  });

  it('applies the severity filter inside the scope', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    // Bob has the only "warning" reviews; Alice must not see them.
    expect((await get('/api/reviews?severity=warning', alice.cookie)).body.data).toEqual([]);
  });

  it('is not widened by operator injection in the query string', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const res = await get('/api/reviews?repo[$ne]=x&severity[$ne]=x', alice.cookie);
    expect(titles(res)).toEqual(['ALICE-SECRET']);
  });
});

describe('GET /api/reviews/:id', () => {
  it('returns your own review to you, and the demo review to logged-out visitors', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    expect((await get(`/api/reviews/${ids.a}`, alice.cookie)).body.data.prTitle).toBe(
      'ALICE-SECRET',
    );
    expect((await get(`/api/reviews/${ids.c}`)).body.data.prTitle).toBe('PUBLIC-DEMO');
  });

  it("answers 404 to a signed-in user for the demo repository's review they do not own", async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    expect((await get(`/api/reviews/${ids.c}`, alice.cookie)).status).toBe(404);
  });

  it("answers 404 for someone else's review, identical to a review that does not exist", async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const others = await get(`/api/reviews/${ids.b}`, alice.cookie);
    const missing = await get(`/api/reviews/${'0'.repeat(24)}`, alice.cookie);
    expect(others.status).toBe(404); // not 403: the id is not confirmed
    expect(others.status).toBe(missing.status);
    expect(others.body).toEqual(missing.body);
    expect(others.text).toBe(missing.text);
    expect(others.text).not.toMatch(/BOB-SECRET|bob\/secret-api/);
  });

  it('answers 404 to a logged-out visitor for any non-demo review', async () => {
    for (const id of [ids.a, ids.b]) expect((await get(`/api/reviews/${id}`)).status).toBe(404);
  });
});

describe('GET /api/stats', () => {
  it('counts only what the caller may see, including the repository list', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const { data } = (await get('/api/stats', alice.cookie)).body;
    expect(data.totals).toEqual({ reviews: 1, comments: 1, repos: 1 });
    expect(data.bySeverity).toEqual({ critical: 1, warning: 0, info: 0 });
    expect(data.repos).toEqual([A.repoFullName]);
    expect(JSON.stringify(data)).not.toContain('bob');
  });

  it('shows a logged-out visitor demo numbers only', async () => {
    const { data } = (await get('/api/stats')).body;
    expect(data.totals).toEqual({ reviews: 1, comments: 1, repos: 1 });
    expect(data.repos).toEqual([C.repoFullName]);
  });
});

describe('access is per repository, not per installation', () => {
  it('hides a repository the user cannot open, even if it belongs to an installation they can reach', async () => {
    // Same installation (an organisation); the member can open "open-repo" but not "hidden-repo".
    await seedReview({
      repoId: 501,
      repoFullName: 'org/open-repo',
      owner: 'org',
      repo: 'open-repo',
      installationId: 9,
      prTitle: 'ORG-OPEN',
    });
    await seedReview({
      repoId: 502,
      repoFullName: 'org/hidden-repo',
      owner: 'org',
      repo: 'hidden-repo',
      installationId: 9,
      prTitle: 'ORG-HIDDEN',
    });
    const member = await loginAs({ userId: 5, login: 'member', repoIds: [501] });
    expect(titles(await get('/api/reviews', member.cookie))).toEqual(['ORG-OPEN']);
  });

  it('matches by repository id, not by name (a repository that was renamed or whose name is reused)', async () => {
    // The old owner of "shared/name" had repo 601; the current one has repo 602.
    await seedReview({
      repoId: 601,
      repoFullName: 'shared/name',
      owner: 'shared',
      repo: 'name',
      installationId: 7,
      prTitle: 'OLD-OWNER',
    });
    const newOwner = await loginAs({ userId: 6, login: 'new', repoIds: [602] });
    expect(titles(await get('/api/reviews?repo=shared/name', newOwner.cookie))).toEqual([]);
  });

  it('hides reviews stored before repository ids existed until they are backfilled', async () => {
    await seedReview({ ...A, repoId: undefined, prTitle: 'LEGACY' });
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual(['ALICE-SECRET']);
  });
});

describe('demo flag', () => {
  it('marks demo rows, and not rows the user owns', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId, C.repoId] });
    const res = await get('/api/reviews', alice.cookie);
    const byTitle = Object.fromEntries(res.body.data.map((r) => [r.prTitle, r.demo]));
    expect(byTitle).toEqual({ 'ALICE-SECRET': false, 'PUBLIC-DEMO': false }); // she owns the demo repo too

    const visitor = await get('/api/reviews');
    expect(visitor.body.data[0].demo).toBe(true);
  });
});

describe('access follows GitHub', () => {
  const aged = (sessionId) =>
    Session.updateOne(
      { _id: hashSessionId(sessionId) },
      { $set: { accessFetchedAt: new Date(Date.now() - 6 * 60 * 1000) } },
    );
  const mockAccess = (repos) => {
    nock('https://api.github.com')
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: [{ id: 1 }] });
    nock('https://api.github.com')
      .get('/user/installations/1/repositories')
      .query(true)
      .reply(200, { repositories: repos.map((id) => ({ id })) });
  };

  it('does not ask GitHub while the cached list is fresh', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const scope = nock('https://api.github.com').get(/.*/).reply(500);
    await get('/api/reviews', alice.cookie);
    expect(scope.isDone()).toBe(false);
  });

  it('re-checks after 5 minutes, so access removed on GitHub disappears', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    expect(titles(await get('/api/reviews', alice.cookie))).toContain('ALICE-SECRET');

    await aged(alice.sessionId);
    mockAccess([]); // she lost access to repo A
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual([]);
  });

  it('picks up newly granted access after the cache window', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [] });
    await aged(alice.sessionId);
    mockAccess([A.repoId]);
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual(['ALICE-SECRET']);
  });

  it('picks up a new installation at once, without waiting for the cache window', async () => {
    const { applyAccessChange } = await import('../../src/services/accessChanges.js');
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [] });
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual([]);

    await applyAccessChange({
      type: 'installation_created',
      installationId: 1,
      account: { login: 'alice', type: 'User' },
    });
    mockAccess([A.repoId]);
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual(['ALICE-SECRET']);
    expect((await get('/api/me', alice.cookie)).body.data.repoCount).toBe(1);
  });

  it('fails closed when GitHub cannot be asked: nothing, never the old list', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    await aged(alice.sessionId);
    nock('https://api.github.com').get('/user/installations').query(true).reply(502);
    const res = await get('/api/reviews', alice.cookie);
    expect(titles(res)).toEqual([]);
    const me = await get('/api/me', alice.cookie);
    expect(me.body.data.accessDegraded).toBe(true);
  });

  it('backs off for 30 s after GitHub fails, still failing closed, then asks again', async () => {
    const { DEGRADED_BACKOFF_MS, loadSession, resolveRepoAccess } =
      await import('../../src/auth/session.js');
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    await aged(alice.sessionId);
    nock('https://api.github.com').get('/user/installations').query(true).reply(403);
    expect((await get('/api/me', alice.cookie)).body.data.accessDegraded).toBe(true);

    // Within the backoff: no GitHub call, and still degraded (not a fresh, empty list).
    const early = nock('https://api.github.com').get(/.*/).query(true).reply(500);
    const res = await get('/api/reviews', alice.cookie);
    expect(titles(res)).toEqual([]);
    const me = await get('/api/me', alice.cookie);
    expect(me.body.data.accessDegraded).toBe(true);
    expect(me.body.data.repoCount).toBe(0);
    expect(early.isDone()).toBe(false);
    nock.cleanAll();

    // After the backoff GitHub is asked again, and a success restores access.
    mockAccess([A.repoId]);
    const session = await loadSession(alice.sessionId);
    const later = new Date(Date.now() + DEGRADED_BACKOFF_MS + 1000);
    expect(await resolveRepoAccess(session, later)).toEqual({
      repoIds: [A.repoId],
      truncated: false,
      degraded: false,
      revoked: false,
    });
  });

  it("shares one GitHub check between a page's parallel requests", async () => {
    const { loadSession, resolveRepoAccess } = await import('../../src/auth/session.js');
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [] });
    await aged(alice.sessionId);
    const session = await loadSession(alice.sessionId);
    let count = 0;
    nock('https://api.github.com')
      .get('/user/installations')
      .query(true)
      .reply(502)
      .persist()
      .on('request', () => (count += 1));
    const results = await Promise.all([1, 2, 3].map(() => resolveRepoAccess(session)));
    expect(results.every((r) => r.degraded && r.repoIds.length === 0)).toBe(true);
    expect(count).toBe(1);
  });

  it('ends the session when GitHub rejects the token (the user revoked the app)', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    await aged(alice.sessionId);
    nock('https://api.github.com')
      .get('/user/installations')
      .query(true)
      .reply(401, { message: 'Bad credentials' });
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual(['PUBLIC-DEMO']);
    expect(await Session.countDocuments()).toBe(0);
    expect((await get('/api/me', alice.cookie)).body.data.user).toBeNull();
  });

  it('ends the session when its token can no longer be decrypted (SESSION_SECRET changed)', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    await aged(alice.sessionId);
    await Session.updateOne(
      { _id: hashSessionId(alice.sessionId) },
      { $set: { token: 'v1.AAAA.AAAA.AAAA' } },
    );
    expect(titles(await get('/api/reviews', alice.cookie))).toEqual(['PUBLIC-DEMO']);
    expect(await Session.countDocuments()).toBe(0);
  });

  it('flags a user whose repository list was cut at the safety limit', async () => {
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    await aged(alice.sessionId);
    nock('https://api.github.com')
      .get('/user/installations')
      .query(true)
      .reply(200, { installations: Array.from({ length: 21 }, (_, i) => ({ id: i + 1 })) });
    nock('https://api.github.com')
      .get(/\/user\/installations\/\d+\/repositories/)
      .query(true)
      .times(20)
      .reply(200, { repositories: [{ id: A.repoId }] });
    expect((await get('/api/me', alice.cookie)).body.data.accessTruncated).toBe(true);
  });
});

describe('the store itself refuses to read without a scope', () => {
  it('throws instead of returning everything', async () => {
    const { findReviews, findReviewById, getReviewStats } =
      await import('../../src/store/index.js');
    await expect(findReviews({ page: 1, limit: 20 })).rejects.toThrow(/scope/);
    await expect(findReviewById(ids.a)).rejects.toThrow(/scope/);
    await expect(getReviewStats({ since: new Date(0) })).rejects.toThrow(/scope/);
  });
});

describe('rate limiting is per signed-in user', () => {
  it('does not let one signed-in user use up a visitor’s allowance', async () => {
    const limited = createApp({
      isDbConnected: () => true,
      demoRepos: [C.repoFullName],
      apiRateLimit: 2,
    });
    const alice = await loginAs({ userId: 1, login: 'alice', repoIds: [A.repoId] });
    const send = (cookie) =>
      cookie
        ? request(limited).get('/api/stats').set('Cookie', cookie)
        : request(limited).get('/api/stats');
    expect((await send(alice.cookie)).status).toBe(200);
    expect((await send(alice.cookie)).status).toBe(200);
    expect((await send(alice.cookie)).status).toBe(429);
    expect((await send()).status).toBe(200); // the anonymous bucket is separate
  });
});
