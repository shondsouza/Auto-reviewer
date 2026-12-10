import { beforeEach, describe, expect, it, vi } from 'vitest';

const reviewPullRequest = vi.fn();
vi.mock('../../src/services/reviewPullRequest.js', () => ({ reviewPullRequest }));

// The stored outbox, faked in memory: what is saved, how often each job was started.
const stored = new Map();
const store = {
  saveReviewJob: vi.fn(async (job) => {
    if (!stored.has(job.deliveryId)) stored.set(job.deliveryId, { job, attempts: 0 });
  }),
  startReviewJob: vi.fn(async (id) => {
    const entry = stored.get(id);
    if (!entry) return null;
    entry.attempts += 1;
    return entry.attempts;
  }),
  deleteReviewJob: vi.fn(async (id) => void stored.delete(id)),
  listReviewJobs: vi.fn(async () => [...stored.values()].map((e) => ({ ...e }))),
  releaseInterruptedClaim: vi.fn(async () => {}),
};
vi.mock('../../src/store/index.js', () => store);

const { MAX_JOB_ATTEMPTS, drainReviewQueue, enqueueReview, resumeReviewJobs } =
  await import('../../src/services/enqueueReview.js');

const job = (id) => ({ deliveryId: `d${id}`, id });

beforeEach(() => {
  stored.clear();
  reviewPullRequest.mockReset();
  vi.clearAllMocks();
});

describe('enqueueReview', () => {
  it('stores the job before resolving, runs jobs one at a time in order, then forgets them', async () => {
    const events = [];
    reviewPullRequest.mockImplementation(async (j) => {
      events.push(`start ${j.id}`);
      await new Promise((r) => setTimeout(r, 15));
      events.push(`end ${j.id}`);
    });
    await expect(enqueueReview(job(1))).resolves.toBe(true);
    expect(stored.has('d1')).toBe(true); // durable before the webhook is answered
    await expect(enqueueReview(job(2))).resolves.toBe(true);
    // No interleaving: the second job waits for the first.
    await vi.waitFor(() => expect(events).toEqual(['start 1', 'end 1', 'start 2', 'end 2']));
    await vi.waitFor(() => expect(stored.size).toBe(0));
  });

  it('rejects when the job cannot be stored, and never runs it', async () => {
    store.saveReviewJob.mockRejectedValueOnce(new Error('db down'));
    await expect(enqueueReview(job(3))).rejects.toThrow('db down');
    await new Promise((r) => setTimeout(r, 20));
    expect(reviewPullRequest).not.toHaveBeenCalled();
  });

  it('survives a job that throws, without an unhandled rejection, and keeps working', async () => {
    reviewPullRequest.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(undefined);
    await enqueueReview(job(4));
    await enqueueReview(job(5));
    await vi.waitFor(() => expect(reviewPullRequest).toHaveBeenCalledTimes(2));
  });

  it('skips a job deleted before it started (its repository was removed)', async () => {
    store.startReviewJob.mockResolvedValueOnce(null);
    await enqueueReview(job(6));
    await vi.waitFor(() => expect(store.startReviewJob).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 10));
    expect(reviewPullRequest).not.toHaveBeenCalled();
  });
});

describe('resumeReviewJobs', () => {
  it('re-queues stored jobs and frees the claim of one that had been started', async () => {
    stored.set('d7', { job: job(7), attempts: 0 });
    stored.set('d8', { job: job(8), attempts: 1 }); // was running when the process died
    reviewPullRequest.mockResolvedValue(undefined);
    await expect(resumeReviewJobs()).resolves.toBe(2);
    expect(store.releaseInterruptedClaim).toHaveBeenCalledTimes(1);
    expect(store.releaseInterruptedClaim).toHaveBeenCalledWith(job(8));
    await vi.waitFor(() => expect(reviewPullRequest).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(stored.size).toBe(0));
  });

  it('gives up on a job that was started too often (it keeps crashing the process)', async () => {
    stored.set('d9', { job: job(9), attempts: MAX_JOB_ATTEMPTS });
    await resumeReviewJobs();
    await vi.waitFor(() => expect(stored.size).toBe(0));
    expect(reviewPullRequest).not.toHaveBeenCalled();
  });
});

describe('drainReviewQueue', () => {
  it('after draining for shutdown, new jobs are refused quietly and reported as not accepted', async () => {
    await drainReviewQueue(500);
    // false (not a throw): the webhook router turns it into a 503 so GitHub redelivers later.
    await expect(enqueueReview(job(10))).resolves.toBe(false);
    expect(store.saveReviewJob).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 20));
    expect(reviewPullRequest).not.toHaveBeenCalled();
  });
});
