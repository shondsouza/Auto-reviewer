import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { applyAccessChange, resetAccessChanges } from '../../src/services/accessChanges.js';
import {
  claimReview,
  deleteReviewJob,
  listReviewJobs,
  releaseInterruptedClaim,
  saveReviewJob,
  startReviewJob,
} from '../../src/store/index.js';
import { Review } from '../../src/store/reviewModel.js';
import { startTestDb } from '../helpers/mongo.js';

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

const job = (over = {}) => ({
  deliveryId: 'd-1',
  installationId: 987654,
  repoId: 1296269,
  repoPrivate: false,
  owner: 'octocat',
  repo: 'hello-world',
  prNumber: 42,
  prTitle: 'Add user lookup endpoint',
  prUrl: 'https://github.com/octocat/hello-world/pull/42',
  author: 'octocat',
  headSha: '9fceb02d0ae598e95dc970b74767f19372d61af8',
  ...over,
});

describe('stored review jobs (durable queue)', () => {
  it('keeps a saved job, unchanged, until it is deleted', async () => {
    await saveReviewJob(job());
    expect(await listReviewJobs()).toEqual([{ job: job(), attempts: 0 }]);
    await deleteReviewJob('d-1');
    expect(await listReviewJobs()).toEqual([]);
  });

  it('a redelivery of the same job keeps one copy and its attempt count', async () => {
    await saveReviewJob(job());
    await startReviewJob('d-1');
    await saveReviewJob(job());
    expect(await listReviewJobs()).toEqual([{ job: job(), attempts: 1 }]);
  });

  it('counts starts, and reports a job that is gone', async () => {
    await saveReviewJob(job());
    expect(await startReviewJob('d-1')).toBe(1);
    expect(await startReviewJob('d-1')).toBe(2);
    expect(await startReviewJob('missing')).toBeNull();
  });

  it('lists jobs oldest first', async () => {
    await saveReviewJob(job({ deliveryId: 'a' }));
    await new Promise((r) => setTimeout(r, 5));
    await saveReviewJob(job({ deliveryId: 'b' }));
    expect((await listReviewJobs()).map((j) => j.job.deliveryId)).toEqual(['a', 'b']);
  });

  it('frees an interrupted claim so the retry can review the commit at once', async () => {
    expect(await claimReview(job())).toBeTruthy();
    // Without the release, the fresh in-progress claim blocks a second claim for 10 minutes.
    expect(await claimReview(job())).toBeNull();
    await releaseInterruptedClaim(job());
    expect(await claimReview(job())).toBeTruthy();
  });

  it('never reopens a finished review', async () => {
    const id = await claimReview(job());
    await Review.updateOne({ _id: id }, { status: 'completed' });
    await releaseInterruptedClaim(job());
    expect((await Review.findById(id).lean()).status).toBe('completed');
  });

  it('uninstalling deletes that installation’s pending jobs, and only those', async () => {
    await saveReviewJob(job({ deliveryId: 'mine' }));
    await saveReviewJob(job({ deliveryId: 'other', installationId: 1 }));
    await applyAccessChange({ type: 'installation_deleted', installationId: 987654 });
    expect((await listReviewJobs()).map((j) => j.job.deliveryId)).toEqual(['other']);
  });

  it('removing a repository deletes its pending jobs, and only those', async () => {
    await saveReviewJob(job({ deliveryId: 'removed' }));
    await saveReviewJob(job({ deliveryId: 'kept', repoId: 5 }));
    await applyAccessChange({ type: 'repos_removed', installationId: 987654, repoIds: [1296269] });
    expect((await listReviewJobs()).map((j) => j.job.deliveryId)).toEqual(['kept']);
  });
});
