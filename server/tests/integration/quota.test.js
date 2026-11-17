import nock from 'nock';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { claimLimitNotice, reserveUsage } from '../../src/store/index.js';
import { Usage } from '../../src/store/usageModel.js';
import { Review } from '../../src/store/reviewModel.js';
import { startTestDb } from '../helpers/mongo.js';
import { answer } from '../helpers/reviewer.js';
import {
  HEAD_SHA,
  mockGroqByFile,
  mockPrFiles,
  REVIEW_PATH,
  runWebhookToCompletion,
  sourceFile,
} from '../helpers/pipeline.js';
import { API } from '../helpers/github.js';
import { loadFixture, postWebhook } from '../helpers/webhook.js';

let db;
beforeAll(async () => {
  db = await startTestDb();
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear();
});

const caps = { installationFiles: 2, globalTokens: 1000 };
const reserve = (over = {}) => reserveUsage({ installationId: 1, estTokens: 100, caps, ...over });

describe('reserveUsage', () => {
  it('allows files up to the per-installation cap, then refuses', async () => {
    expect(await reserve()).toEqual({ ok: true });
    expect(await reserve()).toEqual({ ok: true });
    expect(await reserve()).toEqual({ ok: false, reason: 'installation' });
  });

  it('counts each installation separately', async () => {
    await reserve();
    await reserve();
    expect(await reserve({ installationId: 2 })).toEqual({ ok: true });
  });

  it('refuses when the global token budget would be exceeded, and gives the file back', async () => {
    expect(await reserve({ estTokens: 900 })).toEqual({ ok: true });
    expect(await reserve({ installationId: 2, estTokens: 200 })).toEqual({
      ok: false,
      reason: 'global',
    });
    const inst2 = await Usage.findOne({ _id: /:2$/ }).lean();
    expect(inst2.files).toBe(0);
    expect(await reserve({ installationId: 2, estTokens: 100 })).toEqual({ ok: true });
  });

  it('starts a fresh count on a new UTC day', async () => {
    const today = new Date('2026-11-17T23:59:00Z');
    await reserve({ now: today });
    await reserve({ now: today });
    expect((await reserve({ now: today })).ok).toBe(false);
    expect((await reserve({ now: new Date('2026-11-18T00:01:00Z') })).ok).toBe(true);
  });

  it('never lets concurrent reservations exceed the cap', async () => {
    const results = await Promise.all(Array.from({ length: 10 }, () => reserve()));
    expect(results.filter((r) => r.ok)).toHaveLength(2);
  });

  it('records an expiry so old counters disappear', async () => {
    await reserve();
    expect((await Usage.findOne().lean()).expiresAt.getTime()).toBeGreaterThan(Date.now());
  });
});

describe('claimLimitNotice', () => {
  it('is true once per PR per day', async () => {
    const pr = { repoId: 5, prNumber: 7 };
    expect(await claimLimitNotice(pr)).toBe(true);
    expect(await claimLimitNotice(pr)).toBe(false);
    expect(await claimLimitNotice({ ...pr, prNumber: 8 })).toBe(true);
    expect(await claimLimitNotice({ ...pr, now: new Date(Date.now() + 86_400_000) })).toBe(true);
  });
});

describe('opt-outs and kill switch (webhook)', () => {
  const opened = () => loadFixture('pull_request.opened');
  let onReviewJob;
  let app;
  beforeEach(() => {
    onReviewJob = vi.fn();
    app = createApp({ onReviewJob });
  });
  const ignored = async (payload, reason) => {
    const res = await postWebhook(app, payload, { delivery: `d-${Math.random()}` });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ignored', reason });
    expect(onReviewJob).not.toHaveBeenCalled();
  };
  const withPr = (over) => {
    const p = opened();
    Object.assign(p.pull_request, over);
    return p;
  };

  it('ignores draft PRs', () => ignored(withPr({ draft: true }), 'draft'));
  it('ignores PRs opened by bots', async () => {
    await ignored(withPr({ user: { login: 'dependabot[bot]', type: 'Bot' } }), 'bot_author');
    await ignored(withPr({ user: { login: 'renovate[bot]' } }), 'bot_author');
  });
  it('ignores the skip-sentinel label (any case)', () =>
    ignored(withPr({ labels: [{ name: 'Skip-Sentinel' }] }), 'skip_label'));
  it('ignores [skip sentinel] in the title (any case)', () =>
    ignored(withPr({ title: 'WIP [Skip Sentinel] thing' }), 'skip_title'));

  it('reviews a draft once it is marked ready for review', async () => {
    const p = { ...withPr({ draft: false }), action: 'ready_for_review' };
    const res = await postWebhook(app, p);
    expect(res.status).toBe(202);
    expect(onReviewJob).toHaveBeenCalledOnce();
  });

  it('still reviews an ordinary PR with unrelated labels', async () => {
    const res = await postWebhook(app, withPr({ labels: [{ name: 'bug' }] }));
    expect(res.status).toBe(202);
  });

  it('REVIEWS_PAUSED answers 200 ignored/paused and queues nothing', async () => {
    const paused = createApp({ onReviewJob, reviewsPaused: true });
    const res = await postWebhook(paused, opened());
    expect(res.body).toEqual({ status: 'ignored', reason: 'paused' });
    expect(onReviewJob).not.toHaveBeenCalled();
  });

  it('the kill switch does not block uninstall deletion', async () => {
    const onAccessChange = vi.fn().mockResolvedValue();
    const paused = createApp({ onReviewJob, onAccessChange, reviewsPaused: true });
    const res = await postWebhook(
      paused,
      { action: 'deleted', installation: { id: 1 } },
      { event: 'installation' },
    );
    expect(res.status).toBe(200);
    expect(onAccessChange).toHaveBeenCalledOnce();
  });
});

describe('daily limit inside the pipeline', () => {
  it('reviews what fits, reports the rest, and posts one limit notice', async () => {
    await Usage.create({
      _id: `${new Date().toISOString().slice(0, 10)}:987654`,
      files: 9, // cap is 10 per installation
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    mockPrFiles([sourceFile('src/a.js'), sourceFile('src/b.js')]);
    mockGroqByFile({
      'src/a.js': answer({
        line: 2,
        severity: 'warning',
        category: 'bug',
        message: 'Possible bug.',
      }),
    });
    const posted = { bodies: [] };
    nock(API)
      .post(REVIEW_PATH, (body) => (posted.bodies.push(body), true))
      .times(2) // the review, then the limit notice
      .reply(200, { id: 2, html_url: 'https://x' });

    await runWebhookToCompletion();
    const review = await Review.findOne({ headSha: HEAD_SHA }).lean();
    expect(review.status).toBe('partial');
    expect(review.filesFailed).toEqual([{ path: 'src/b.js', error: 'daily_limit_reached' }]);
    expect(posted.bodies.some((b) => /daily review limit/i.test(b.body))).toBe(true);
    expect(posted.bodies).toHaveLength(2);
  });
});
