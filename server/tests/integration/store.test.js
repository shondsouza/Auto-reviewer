import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  claimReview,
  completeReview,
  failInterruptedReviews,
  failReview,
  findReviewById,
  isDbConnected,
} from '../../src/store/index.js';
import { Review } from '../../src/store/reviewModel.js';
import { startTestDb } from '../helpers/mongo.js';

const SHA = '9fceb02d0ae598e95dc970b74767f19372d61af8';
const job = (over = {}) => ({
  deliveryId: 'delivery-1',
  installationId: 987654,
  repoId: 1296269,
  repoPrivate: false,
  owner: 'octocat',
  repo: 'hello-world',
  prNumber: 42,
  prTitle: 'Add user lookup endpoint',
  prUrl: 'https://github.com/octocat/hello-world/pull/42',
  author: 'octocat',
  headSha: SHA,
  ...over,
});
const outcome = (over = {}) => ({
  status: 'completed',
  filesReviewed: [{ path: 'src/a.js', provider: 'groq' }],
  filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
  filesFailed: [],
  comments: [
    {
      path: 'src/a.js',
      line: 2,
      severity: 'critical',
      category: 'security',
      message: 'Injection.',
      suggestion: 'Parameterise.',
    },
  ],
  totalFindings: 3,
  providers: ['groq'],
  durationMs: 8450,
  githubReviewId: 777,
  error: null,
  ...over,
});
/** Sees everything seeded for octocat/hello-world (the repo these tests use). */
const scope = { repoIds: [1296269], repoNames: [] };
const aged = (id, ms) =>
  Review.collection.updateOne(
    { _id: new Review.base.Types.ObjectId(id) },
    { $set: { updatedAt: new Date(Date.now() - ms) } },
  );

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

describe('claimReview', () => {
  it('creates an in_progress review with the job details and returns its id', async () => {
    const id = await claimReview(job());
    expect(id).toMatch(/^[0-9a-f]{24}$/);
    expect(await findReviewById(id, scope)).toMatchObject({
      id,
      status: 'in_progress',
      repoFullName: 'octocat/hello-world',
      owner: 'octocat',
      repo: 'hello-world',
      prNumber: 42,
      prTitle: 'Add user lookup endpoint',
      author: 'octocat',
      headSha: SHA,
      installationId: 987654,
      repoId: 1296269,
      repoPrivate: false,
      deliveryId: 'delivery-1',
      comments: [],
    });
  });

  it('returns null for the same commit, whatever the delivery id', async () => {
    expect(await claimReview(job())).not.toBeNull();
    expect(await claimReview(job({ deliveryId: 'delivery-2' }))).toBeNull();
    expect(await Review.countDocuments()).toBe(1);
  });

  it('lets exactly one of many simultaneous claims win', async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, i) => claimReview(job({ deliveryId: `d${i}` }))),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await Review.countDocuments()).toBe(1);
  });

  it('treats a new commit on the same PR, and the same commit on another PR, as separate reviews', async () => {
    const ids = [
      await claimReview(job()),
      await claimReview(job({ headSha: 'a'.repeat(40) })),
      await claimReview(job({ prNumber: 43 })),
      await claimReview(job({ repo: 'other-repo' })),
    ];
    expect(ids.every(Boolean)).toBe(true);
    expect(await Review.countDocuments()).toBe(4);
  });

  it('is case-insensitive about the SHA', async () => {
    await claimReview(job());
    expect(await claimReview(job({ headSha: SHA.toUpperCase() }))).toBeNull();
  });

  it.each(['completed', 'partial'])('does not let a %s review be claimed again', async (status) => {
    const id = await claimReview(job());
    await completeReview(id, outcome({ status }));
    expect(await claimReview(job({ deliveryId: 'redelivery' }))).toBeNull();
  });

  it('lets a failed review be claimed again, and resets what the failed run recorded', async () => {
    const id = await claimReview(job());
    await failReview(
      id,
      outcome({ status: 'failed', error: 'all_files_failed', githubReviewId: null, comments: [] }),
    );

    const again = await claimReview(job({ deliveryId: 'retry' }));

    expect(again).toBe(id);
    expect(await findReviewById(id, scope)).toMatchObject({
      status: 'in_progress',
      deliveryId: 'retry',
      error: null,
      filesReviewed: [],
      totalFindings: 0,
    });
    expect(await Review.countDocuments()).toBe(1);
  });

  it('does not steal a review that is in progress and recent', async () => {
    const id = await claimReview(job());
    await aged(id, 9 * 60 * 1000);
    expect(await claimReview(job({ deliveryId: 'impatient' }))).toBeNull();
  });

  it('takes over an in_progress review older than 10 minutes (crashed process)', async () => {
    const id = await claimReview(job());
    await aged(id, 11 * 60 * 1000);
    expect(await claimReview(job({ deliveryId: 'takeover' }))).toBe(id);
  });

  it('lets only one of many simultaneous reclaims of a failed review win', async () => {
    const id = await claimReview(job());
    await failReview(id, outcome({ status: 'failed', error: 'x' }));
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, i) => claimReview(job({ deliveryId: `r${i}` }))),
    );
    expect(results.filter(Boolean)).toEqual([id]);
  });
});

describe('failInterruptedReviews (start-up)', () => {
  it('marks reviews left in progress by an earlier process as failed with error "interrupted"', async () => {
    const stale = await claimReview(job());
    await aged(stale, 11 * 60 * 1000);
    const recent = await claimReview(job({ headSha: 'c'.repeat(40) }));
    await aged(recent, 60 * 1000); // possibly running on another instance right now
    const done = await claimReview(job({ headSha: 'd'.repeat(40) }));
    await completeReview(done, outcome());
    await aged(done, 60 * 60 * 1000);

    expect(await failInterruptedReviews()).toBe(1);

    expect(await Review.findById(stale).lean()).toMatchObject({
      status: 'failed',
      error: 'interrupted',
    });
    expect((await Review.findById(recent).lean()).status).toBe('in_progress');
    expect((await Review.findById(done).lean()).status).toBe('completed');
    // Failed is final but can be claimed again, so a redelivery of that commit still gets a review.
    expect(await claimReview(job({ deliveryId: 'redelivered' }))).toBe(stale);
  });

  it('does nothing when no review is in progress', async () => {
    expect(await failInterruptedReviews()).toBe(0);
  });
});

describe('completeReview and failReview', () => {
  it('stores everything the dashboard needs', async () => {
    const id = await claimReview(job());
    await completeReview(
      id,
      outcome({
        status: 'partial',
        filesFailed: [{ path: 'src/b.js', error: 'invalid_output' }],
        providers: ['groq', 'gemini'],
      }),
    );

    expect(await findReviewById(id, scope)).toMatchObject({
      status: 'partial',
      providers: ['groq', 'gemini'],
      durationMs: 8450,
      filesReviewed: [{ path: 'src/a.js', provider: 'groq' }],
      filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
      filesFailed: [{ path: 'src/b.js', error: 'invalid_output' }],
      comments: [
        {
          path: 'src/a.js',
          line: 2,
          severity: 'critical',
          category: 'security',
          message: 'Injection.',
          suggestion: 'Parameterise.',
        },
      ],
      totalFindings: 3,
      githubReviewId: 777,
    });
  });

  it('records a failure with its reason, keeping what was learned', async () => {
    const id = await claimReview(job());
    await failReview(
      id,
      outcome({
        status: 'failed',
        error: 'github_error_403',
        comments: [],
        githubReviewId: null,
        filesReviewed: [],
      }),
    );
    const stored = await findReviewById(id, scope);
    expect(stored).toMatchObject({
      status: 'failed',
      error: 'github_error_403',
      filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
    });
  });

  it('refuses comments with an invalid severity or category', async () => {
    const id = await claimReview(job());
    const bad = outcome({
      comments: [{ path: 'a.js', line: 1, severity: 'blocker', category: 'bug', message: 'm' }],
    });
    await expect(completeReview(id, bad)).rejects.toThrow(/severity/);
    expect((await findReviewById(id, scope)).status).toBe('in_progress');
  });
});

describe('findReviewById', () => {
  it('returns a plain object without Mongoose internals', async () => {
    const stored = await findReviewById(await claimReview(job()), scope);
    expect(stored).not.toHaveProperty('_id');
    expect(stored).not.toHaveProperty('__v');
    expect(stored.createdAt).toBeInstanceOf(Date);
  });

  it('returns null for unknown and malformed ids', async () => {
    expect(await findReviewById('0'.repeat(24), scope)).toBeNull();
    expect(await findReviewById('not-an-id', scope)).toBeNull();
  });
});

describe('isDbConnected', () => {
  it('is true while connected', () => {
    expect(isDbConnected()).toBe(true);
  });
});

describe('indexes', () => {
  it('creates the unique idempotency index and the dashboard indexes', async () => {
    const indexes = await Review.collection.indexes();
    const byKey = (key) => indexes.find((i) => JSON.stringify(i.key) === JSON.stringify(key));
    expect(byKey({ repoFullName: 1, prNumber: 1, headSha: 1 })).toMatchObject({ unique: true });
    expect(byKey({ createdAt: -1 })).toBeDefined();
    expect(byKey({ repoFullName: 1, createdAt: -1 })).toBeDefined();
    expect(byKey({ 'comments.severity': 1, createdAt: -1 })).toBeDefined();
  });
});
