import mongoose from 'mongoose';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createReviewer } from '../../src/reviewer/reviewDiff.js';
import { recoverMissedDeliveries } from '../../src/services/recoverDeliveries.js';
import {
  applyAccessChange,
  isAccessRemoved,
  resetAccessChanges,
} from '../../src/services/accessChanges.js';
import { reviewPullRequest } from '../../src/services/reviewPullRequest.js';
import { backfillExpiry, claimReview } from '../../src/store/index.js';
import { Review } from '../../src/store/reviewModel.js';
import { startTestDb } from '../helpers/mongo.js';
import {
  FAST_QUEUE,
  SAMPLE_PATCH,
  answer,
  fakeProvider,
  fileDiff,
  serverError,
} from '../helpers/reviewer.js';
import { seedReview } from '../helpers/seed.js';
import { loadFixture, postWebhook } from '../helpers/webhook.js';

const DAY_MS = 86_400_000;
const diff = () => fileDiff('src/users.js', SAMPLE_PATCH);

let db;
beforeAll(async () => {
  db = await startTestDb();
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear();
  resetAccessChanges();
});

describe('private repositories and the Gemini fallback', () => {
  const build = (groq, gemini, privateProviders) =>
    createReviewer({
      providers: [groq, gemini],
      privateProviders,
      maxCommentsPerFile: 3,
      queueOptions: FAST_QUEUE,
    });

  it('never calls Gemini for a private repo when only Groq is approved, even if Groq fails', async () => {
    const groq = fakeProvider('groq', serverError());
    const gemini = fakeProvider('gemini', answer({ line: 2 }));
    const result = await build(groq, gemini, ['groq'])(diff(), { isPrivate: true });
    expect(gemini.calls).toHaveLength(0);
    expect(result.comments).toEqual([]);
    expect(result.error).toMatch(/^private_repo_provider_failed/);
  });

  it('still falls back to Gemini for a public repo', async () => {
    const groq = fakeProvider('groq', serverError());
    const gemini = fakeProvider('gemini', answer({ line: 2 }));
    const result = await build(groq, gemini, ['groq'])(diff(), { isPrivate: false });
    expect(result.provider).toBe('gemini');
  });

  it('falls back for a private repo when Gemini is approved', async () => {
    const groq = fakeProvider('groq', serverError());
    const gemini = fakeProvider('gemini', answer({ line: 2 }));
    const result = await build(groq, gemini, ['groq', 'gemini'])(diff(), { isPrivate: true });
    expect(result.provider).toBe('gemini');
  });
});

describe('uninstall deletes stored reviews', () => {
  const payload = (event, over) => ({ installation: { id: 987654 }, ...over, event });
  const send = (app, event, body, delivery) => postWebhook(app, body, { event, delivery });

  it('installation.deleted removes that installation only', async () => {
    await seedReview({ installationId: 987654 });
    await seedReview({ installationId: 987654 });
    await seedReview({ installationId: 111 });
    const app = createApp();
    const res = await send(app, 'installation', { action: 'deleted', ...payload() }, 'u1');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'processed', type: 'installation_deleted' });
    expect(await Review.countDocuments({ installationId: 987654 })).toBe(0);
    expect(await Review.countDocuments({ installationId: 111 })).toBe(1);
  });

  it('installation_repositories.removed removes only those repositories', async () => {
    await seedReview({ repoId: 10 });
    await seedReview({ repoId: 11 });
    const app = createApp();
    const res = await send(
      app,
      'installation_repositories',
      { action: 'removed', ...payload(), repositories_removed: [{ id: 10 }] },
      'u2',
    );
    expect(res.status).toBe(200);
    expect(await Review.countDocuments({ repoId: 10 })).toBe(0);
    expect(await Review.countDocuments({ repoId: 11 })).toBe(1);
  });

  it('ignores other installation actions (suspend, etc.) and deletes nothing', async () => {
    await seedReview();
    const res = await send(createApp(), 'installation', { action: 'suspend', ...payload() }, 'u3');
    expect(res.body).toEqual({ status: 'ignored', reason: 'unsupported_action' });
    expect(await Review.countDocuments()).toBe(1);
  });

  it('answers 500 when the database cannot delete, so the delivery counts as failed', async () => {
    const onAccessChange = vi.fn().mockRejectedValue(new Error('db down'));
    const res = await send(
      createApp({ onAccessChange }),
      'installation',
      { action: 'deleted', ...payload() },
      'u4',
    );
    expect(res.status).toBe(500);
  });

  it('applies a redelivery of an access change that failed the first time', async () => {
    const onAccessChange = vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue();
    const app = createApp({ onAccessChange });
    const body = { action: 'deleted', ...payload() };
    expect((await send(app, 'installation', body, 'u4b')).status).toBe(500);

    const retry = await send(app, 'installation', body, 'u4b');
    expect(retry.body).toEqual({ status: 'processed', type: 'installation_deleted' });
    expect(onAccessChange).toHaveBeenCalledTimes(2);
    // Once handled, the same delivery is a duplicate again.
    expect((await send(app, 'installation', body, 'u4b')).body).toEqual({
      status: 'ignored',
      reason: 'duplicate_delivery',
    });
  });

  it('rejects a malformed uninstall payload with 400', async () => {
    const res = await send(createApp(), 'installation', { action: 'deleted' }, 'u5');
    expect(res.status).toBe(400);
  });

  it('a review that finishes after the uninstall does not bring the data back', async () => {
    const id = await claimReview({ ...job(), headSha: 'a'.repeat(40) });
    const app = createApp();
    await send(app, 'installation', { action: 'deleted', ...payload() }, 'u6');
    expect(await Review.countDocuments()).toBe(0);
    // the in-flight review now saves its result
    const { completeReview } = await import('../../src/store/index.js');
    await completeReview(id, { status: 'completed', providers: [], comments: [] });
    expect(await Review.countDocuments()).toBe(0);
  });

  it('a job queued before the uninstall is skipped and stores nothing', async () => {
    const app = createApp();
    await send(app, 'installation', { action: 'deleted', ...payload() }, 'u7');
    expect(isAccessRemoved({ installationId: 987654, repoId: 1 })).toBe(true);
    const outcome = await reviewPullRequest(job());
    expect(outcome.status).toBe('skipped');
    expect(await Review.countDocuments()).toBe(0);
  });

  it('a replayed created for a deleted installation does not let reviews through again', async () => {
    const app = createApp();
    await send(app, 'installation', { action: 'deleted', ...payload() }, 'u8');
    await send(app, 'installation', { action: 'created', ...payload() }, 'u9');
    expect(isAccessRemoved({ installationId: 987654, repoId: 1 })).toBe(true);
  });

  it('a removed repository is skipped until it is added back', async () => {
    const app = createApp();
    await send(
      app,
      'installation_repositories',
      { action: 'removed', ...payload(), repositories_removed: [{ id: 1296269 }] },
      'u10',
    );
    expect(isAccessRemoved({ installationId: 987654, repoId: 1296269 })).toBe(true);
    await send(
      app,
      'installation_repositories',
      { action: 'added', ...payload(), repositories_added: [{ id: 1296269 }] },
      'u11',
    );
    expect(isAccessRemoved({ installationId: 987654, repoId: 1296269 })).toBe(false);
  });

  it('a repository removed from one installation is not blocked under a new installation', async () => {
    // Uninstall + reinstall gives a new installation id and arrives as `installation.created`,
    // which never clears the old removal; the block must not carry over to the new id.
    await applyAccessChange({ type: 'repos_removed', installationId: 100, repoIds: [42] });
    expect(isAccessRemoved({ installationId: 200, repoId: 42 })).toBe(false);
    expect(isAccessRemoved({ installationId: 100, repoId: 42 })).toBe(true);
  });

  it('still routes pull_request events to the review queue', async () => {
    const onReviewJob = vi.fn();
    const res = await postWebhook(createApp({ onReviewJob }), loadFixture('pull_request.opened'));
    expect(res.status).toBe(202);
    expect(onReviewJob).toHaveBeenCalledOnce();
  });
});

function job() {
  return {
    deliveryId: 'd',
    installationId: 987654,
    repoId: 1296269,
    repoPrivate: false,
    owner: 'octocat',
    repo: 'hello-world',
    prNumber: 42,
    prTitle: 't',
    prUrl: 'https://github.com/octocat/hello-world/pull/42',
    author: 'octocat',
    headSha: '9fceb02d0ae598e95dc970b74767f19372d61af8',
  };
}

describe('retention', () => {
  it('a new review expires after the retention period', async () => {
    const before = Date.now();
    const id = await claimReview(job(), { retentionDays: 30 });
    const doc = await Review.findById(id).lean();
    expect(doc.expiresAt.getTime()).toBeGreaterThanOrEqual(before + 30 * DAY_MS - 1000);
    expect(doc.expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 30 * DAY_MS + 1000);
  });

  it('re-claiming a failed review restarts the clock', async () => {
    const id = await claimReview(job(), { retentionDays: 1 });
    await Review.updateOne({ _id: id }, { status: 'failed' });
    await claimReview(job(), { retentionDays: 10 });
    const doc = await Review.findById(id).lean();
    expect(doc.expiresAt.getTime()).toBeGreaterThan(Date.now() + 9 * DAY_MS);
  });

  it('has a TTL index on expiresAt so MongoDB deletes expired reviews itself', async () => {
    await Review.init();
    const indexes = await Review.collection.indexes();
    const ttl = indexes.find((i) => i.key.expiresAt === 1);
    expect(ttl?.expireAfterSeconds).toBe(0);
  });

  it('backfills expiry from the creation date and never moves an existing one', async () => {
    const created = new Date(Date.now() - 20 * DAY_MS);
    const old = await seedReview({ createdAt: created });
    await Review.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(old) },
      { $unset: { expiresAt: '' } },
    );
    const fixed = new Date(Date.now() + 5 * DAY_MS);
    const keep = await seedReview({ expiresAt: fixed });

    expect(await backfillExpiry(90)).toBe(1);
    const oldDoc = await Review.findById(old).lean();
    expect(Math.round((oldDoc.expiresAt - created) / DAY_MS)).toBe(90);
    expect((await Review.findById(keep).lean()).expiresAt.getTime()).toBe(fixed.getTime());
  });
});

describe('redelivery recovery covers uninstall events', () => {
  it('is wired for installation events (smoke: no deliveries, no crash)', async () => {
    const nock = (await import('nock')).default;
    const { mockInstallationToken: _ignored } = await import('../helpers/github.js');
    nock('https://api.github.com').get('/app/hook/deliveries').query(true).reply(200, []);
    expect(await recoverMissedDeliveries()).toBe(0);
  });
});
