import nock from 'nock';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { applyAccessChange, resetAccessChanges } from '../../src/services/accessChanges.js';
import { isAdmin } from '../../src/services/admin.js';
import { addAdmin, getAdminReviewStats, removeAdmin } from '../../src/store/index.js';
import { collectFeedback } from '../../src/services/collectFeedback.js';
import { getStats } from '../../src/services/dashboard.js';
import { Installation } from '../../src/store/installationModel.js';
import { Review } from '../../src/store/reviewModel.js';
import { loginAs } from '../helpers/auth.js';
import { API, mockInstallationToken } from '../helpers/github.js';
import { startTestDb } from '../helpers/mongo.js';
import { comment, daysAgo, seedReview } from '../helpers/seed.js';
import { loadFixture, postWebhook } from '../helpers/webhook.js';

const COMMENTS_PATH = '/repos/octocat/hello-world/pulls/42/comments';
const PR = {
  installationId: 987654,
  repoId: 1296269,
  owner: 'octocat',
  repo: 'hello-world',
  prNumber: 42,
};

let db;
beforeAll(async () => {
  db = await startTestDb();
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear();
  await Installation.deleteMany({});
  resetAccessChanges();
});

const ghComment = (over) => ({
  pull_request_review_id: 777,
  path: 'src/a.js',
  line: 2,
  reactions: { '+1': 0, '-1': 0, heart: 5 },
  user: { login: 'someone-who-reacted' },
  ...over,
});

describe('pull_request.closed webhook', () => {
  it('answers 202 and hands the PR to the feedback collector', async () => {
    const onFeedback = vi.fn();
    const onReviewJob = vi.fn();
    const res = await postWebhook(createApp({ onFeedback, onReviewJob }), {
      ...loadFixture('pull_request.opened'),
      action: 'closed',
    });
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ status: 'queued', type: 'feedback' });
    expect(onFeedback).toHaveBeenCalledWith(PR);
    expect(onReviewJob).not.toHaveBeenCalled();
  });

  it('rejects a malformed closed payload with 400', async () => {
    const res = await postWebhook(createApp({ onFeedback: vi.fn() }), {
      action: 'closed',
      number: 1,
    });
    expect(res.status).toBe(400);
  });

  it('is not blocked by the kill switch', async () => {
    const onFeedback = vi.fn();
    const res = await postWebhook(createApp({ onFeedback, reviewsPaused: true }), {
      ...loadFixture('pull_request.opened'),
      action: 'closed',
    });
    expect(res.status).toBe(202);
    expect(onFeedback).toHaveBeenCalledOnce();
  });
});

describe('collectFeedback', () => {
  const seedPosted = (over = {}) =>
    seedReview({
      prNumber: 42,
      githubReviewId: 777,
      comments: [comment('critical', 'bug'), comment('info', 'logic', { line: 9 })],
      ...over,
    });

  it('stores per-comment 👍/👎 counts matched by review id, path and line', async () => {
    const id = await seedPosted();
    mockInstallationToken(987654);
    nock(API)
      .get(COMMENTS_PATH)
      .query(true)
      .reply(200, [
        ghComment({ reactions: { '+1': 3, '-1': 1 } }),
        ghComment({ line: 9, reactions: { '+1': 0, '-1': 2 } }),
        // a different review's comment on the same line must not be counted
        ghComment({ pull_request_review_id: 999, reactions: { '+1': 50, '-1': 50 } }),
      ]);

    expect(await collectFeedback(PR)).toBe(1);
    const review = await Review.findById(id).lean();
    expect(review.comments.map((c) => c.reactions)).toEqual([
      { up: 3, down: 1 },
      { up: 0, down: 2 },
    ]);
    expect(review.feedbackCheckedAt).toBeInstanceOf(Date);
  });

  it('matches on the line of the reviewed commit after a later push moved the comment', async () => {
    const id = await seedPosted(); // findings stored at src/a.js:2 and src/a.js:9
    mockInstallationToken(987654);
    nock(API)
      .get(COMMENTS_PATH)
      .query(true)
      .reply(200, [
        // A push added 7 lines above: GitHub now shows the first comment on line 9, which is
        // the stored line of the second finding.
        ghComment({ line: 9, original_line: 2, reactions: { '+1': 4, '-1': 0 } }),
        ghComment({ line: 16, original_line: 9, reactions: { '+1': 0, '-1': 1 } }),
      ]);

    await collectFeedback(PR);
    const review = await Review.findById(id).lean();
    expect(review.comments.map((c) => c.reactions)).toEqual([
      { up: 4, down: 0 },
      { up: 0, down: 1 },
    ]);
  });

  it('keeps votes apart when two findings share a path and line', async () => {
    const id = await seedPosted({
      comments: [comment('critical', 'bug'), comment('warning', 'logic')], // both src/a.js:2
    });
    mockInstallationToken(987654);
    nock(API)
      .get(COMMENTS_PATH)
      .query(true)
      .reply(200, [
        ghComment({ reactions: { '+1': 3, '-1': 0 } }),
        ghComment({ reactions: { '+1': 0, '-1': 2 } }),
      ]);
    await collectFeedback(PR);
    const review = await Review.findById(id).lean();
    expect(review.comments.map((c) => c.reactions)).toEqual([
      { up: 3, down: 0 },
      { up: 0, down: 2 },
    ]);
  });

  it('stores counts only: no reactor identities and no other reaction types', async () => {
    const id = await seedPosted();
    mockInstallationToken(987654);
    nock(API)
      .get(COMMENTS_PATH)
      .query(true)
      .reply(200, [ghComment({ reactions: { '+1': 1, heart: 9 } })]);
    await collectFeedback(PR);
    const raw = JSON.stringify(await Review.findById(id).lean());
    expect(raw).not.toContain('someone-who-reacted');
    expect(raw).not.toContain('heart');
  });

  it('leaves a comment at zero when GitHub shows no matching comment', async () => {
    const id = await seedPosted();
    mockInstallationToken(987654);
    nock(API).get(COMMENTS_PATH).query(true).reply(200, []);
    await collectFeedback(PR);
    const review = await Review.findById(id).lean();
    expect(review.comments.every((c) => c.reactions.up === 0 && c.reactions.down === 0)).toBe(true);
    expect(review.feedbackCheckedAt).toBeInstanceOf(Date);
  });

  it('does nothing when there is no posted review for the PR', async () => {
    await seedReview({ prNumber: 42, githubReviewId: undefined });
    expect(await collectFeedback(PR)).toBe(0); // no GitHub call is mocked: none may be made
  });

  it('never throws when GitHub fails, and changes nothing', async () => {
    const id = await seedPosted();
    mockInstallationToken(987654);
    nock(API).get(COMMENTS_PATH).query(true).reply(500, { message: 'boom' });
    await expect(collectFeedback(PR)).resolves.toBe(0);
    expect((await Review.findById(id).lean()).feedbackCheckedAt).toBeUndefined();
  });

  it('does nothing for a repository whose access was removed', async () => {
    await seedPosted();
    await applyAccessChange({ type: 'repos_removed', installationId: 987654, repoIds: [1296269] });
    await seedPosted({ repoId: 1296269 }); // data written after the removal
    expect(await collectFeedback(PR)).toBe(0);
  });
});

describe('helpful rate in stats', () => {
  const access = (repoIds) => ({ repoIds, demoRepos: [] });
  const voted = (up, down, over = {}) =>
    seedReview({
      comments: [comment('info', 'bug', { reactions: { up, down } })],
      ...over,
    });

  it('is null with no votes, never a made-up 0%', async () => {
    await voted(0, 0);
    const { helpful } = await getStats(access([1296269]));
    expect(helpful).toEqual({ up: 0, down: 0, votes: 0, rate: null });
  });

  it('sums votes and computes 👍 / (👍 + 👎)', async () => {
    await voted(3, 1);
    await voted(1, 0);
    const { helpful } = await getStats(access([1296269]));
    expect(helpful).toEqual({ up: 4, down: 1, votes: 5, rate: 0.8 });
  });

  it('excludes votes on repositories the viewer cannot access', async () => {
    await voted(2, 0);
    await voted(40, 40, { repoId: 555, repoFullName: 'x/y', owner: 'x', repo: 'y' });
    const { helpful } = await getStats(access([1296269]));
    expect(helpful).toMatchObject({ up: 2, down: 0 });
  });
});

const ADMIN_EMAIL = 'owner@example.com';

describe('admin view', () => {
  let app;
  beforeAll(() => {
    app = createApp({ isDbConnected: () => true });
  });

  beforeEach(async () => {
    await addAdmin(ADMIN_EMAIL);
  });

  it('isAdmin trusts only the flag the access middleware sets', () => {
    expect(isAdmin({ id: 8, login: 'owner', isAdmin: true })).toBe(true);
    expect(isAdmin({ id: 8, login: 'owner' })).toBe(false);
    expect(isAdmin({ id: 8, login: 'owner', isAdmin: 'true' })).toBe(false);
    expect(isAdmin(null)).toBe(false);
  });

  it('is 404 for a session whose email is not on the admin list', async () => {
    const other = await loginAs({ userId: 7, login: 'eve', adminEmail: 'eve@example.com' });
    const res = await request(app).get('/api/admin/stats').set('Cookie', other.cookie);
    expect(res.status).toBe(404);
  });

  it('stops admin access as soon as the email is removed from the list', async () => {
    const boss = await loginAs({ userId: 8, login: 'owner', adminEmail: ADMIN_EMAIL });
    const get = () => request(app).get('/api/admin/stats').set('Cookie', boss.cookie);
    expect((await get()).status).toBe(200);
    await removeAdmin(ADMIN_EMAIL);
    expect((await get()).status).toBe(404);
  });

  it('is 404 for a logged-out visitor, identical to an unknown route', async () => {
    const res = await request(app).get('/api/admin/stats');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('is 404 for a signed-in user who is not an admin', async () => {
    const eve = await loginAs({ userId: 7, login: 'eve' });
    const res = await request(app).get('/api/admin/stats').set('Cookie', eve.cookie);
    expect(res.status).toBe(404);
  });

  it('returns aggregates only for an admin', async () => {
    await seedReview({
      repoFullName: 'secret-org/secret-repo',
      owner: 'secret-org',
      repo: 'secret-repo',
      comments: [
        comment('critical', 'bug', {
          message: 'UNIQUE-COMMENT-TEXT',
          reactions: { up: 2, down: 1 },
        }),
      ],
    });
    await Installation.create({ _id: 1, accountLogin: 'acct', installedAt: new Date() });
    const boss = await loginAs({ userId: 8, login: 'owner', adminEmail: ADMIN_EMAIL });
    const res = await request(app).get('/api/admin/stats').set('Cookie', boss.cookie);
    expect(res.status).toBe(200);
    const { data } = res.body;
    expect(data.installations).toEqual({ ever: 1, current: 1 });
    expect(data.activeInstallations).toBe(1);
    expect(data.perDay).toHaveLength(14);
    expect(data.perDay.at(-1)).toMatchObject({ prs: 1, files: 1 });
    expect(data.helpful).toMatchObject({ up: 2, down: 1, votes: 3 });
    expect(data.quotaToday).toMatchObject({ tokens: 0 });
    const text = JSON.stringify(res.body);
    for (const secret of ['secret-org', 'secret-repo', 'src/a.js', 'UNIQUE-COMMENT-TEXT', 'acct']) {
      expect(text).not.toContain(secret);
    }
  });

  it('counts distinct pull requests per day, not one per reviewed commit', async () => {
    const today = daysAgo(0);
    const yesterday = daysAgo(1);
    // PR 5 pushed three times today, the same number in another repository, and PR 6.
    for (let i = 0; i < 3; i++) await seedReview({ prNumber: 5, createdAt: today });
    await seedReview({ prNumber: 5, repoFullName: 'octocat/other', createdAt: today });
    await seedReview({ prNumber: 6, createdAt: today });
    // A push to PR 5 yesterday counts on that day too.
    await seedReview({ prNumber: 5, createdAt: yesterday });

    const { perDay } = await getAdminReviewStats({ since: daysAgo(7) });
    const day = (d) => perDay.find((p) => p.date === d.toISOString().slice(0, 10));
    expect(day(today)).toEqual({ date: today.toISOString().slice(0, 10), prs: 3, files: 5 });
    expect(day(yesterday)).toMatchObject({ prs: 1, files: 1 });
  });

  it('/api/me reports isAdmin', async () => {
    const boss = await loginAs({ userId: 8, login: 'owner', adminEmail: ADMIN_EMAIL });
    const eve = await loginAs({ userId: 7, login: 'eve' });
    const get = (c) => request(app).get('/api/me').set('Cookie', c.cookie);
    expect((await get(boss)).body.data.isAdmin).toBe(true);
    expect((await get(eve)).body.data.isAdmin).toBe(false);
    expect((await request(app).get('/api/me')).body.data.isAdmin).toBe(false);
  });
});

describe('installation records', () => {
  const send = (app, action, id = 31) =>
    postWebhook(
      app,
      { action, installation: { id, account: { login: 'octo-org', type: 'Organization' } } },
      { event: 'installation', delivery: `i-${action}-${Math.random()}` },
    );

  it('created records the account; deleted erases it and sets removedAt; a replayed created changes nothing', async () => {
    const app = createApp();
    await send(app, 'created');
    let doc = await Installation.findById(31).lean();
    expect(doc).toMatchObject({ accountLogin: 'octo-org', accountType: 'Organization' });
    expect(doc.installedAt).toBeInstanceOf(Date);
    expect(doc.removedAt).toBeUndefined();

    await send(app, 'deleted');
    doc = await Installation.findById(31).lean();
    expect(doc.removedAt).toBeInstanceOf(Date);
    expect(doc.accountLogin).toBeUndefined();
    expect(doc.accountType).toBeUndefined();

    await send(app, 'created');
    doc = await Installation.findById(31).lean();
    expect(doc.removedAt).toBeInstanceOf(Date);
    expect(doc.accountLogin).toBeUndefined();
  });
});
