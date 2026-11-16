import { describe, expect, it, vi } from 'vitest';

const reviewPullRequest = vi.fn();
vi.mock('../../src/services/reviewPullRequest.js', () => ({ reviewPullRequest }));
const { drainReviewQueue, enqueueReview } = await import('../../src/services/enqueueReview.js');

describe('enqueueReview', () => {
  it('returns immediately and runs jobs one at a time, in order', async () => {
    const events = [];
    reviewPullRequest.mockImplementation(async (job) => {
      events.push(`start ${job.id}`);
      await new Promise((r) => setTimeout(r, 15));
      events.push(`end ${job.id}`);
    });
    enqueueReview({ id: 1 });
    enqueueReview({ id: 2 });
    expect(events).toEqual([]); // enqueueing never runs the job synchronously
    // No interleaving: the second job waits for the first.
    await vi.waitFor(() => expect(events).toEqual(['start 1', 'end 1', 'start 2', 'end 2']));
  });

  it('survives a job that throws, without an unhandled rejection, and keeps working', async () => {
    reviewPullRequest.mockReset();
    reviewPullRequest.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(undefined);
    enqueueReview({ id: 3 });
    enqueueReview({ id: 4 });
    await vi.waitFor(() => expect(reviewPullRequest).toHaveBeenCalledTimes(2));
  });

  it('after draining for shutdown, new jobs are refused quietly', async () => {
    reviewPullRequest.mockReset();
    await drainReviewQueue(500);
    expect(() => enqueueReview({ id: 5 })).not.toThrow();
    await new Promise((r) => setTimeout(r, 20));
    expect(reviewPullRequest).not.toHaveBeenCalled();
  });
});
