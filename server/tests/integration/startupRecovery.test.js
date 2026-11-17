import nock from 'nock';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { recoverMissedDeliveries } from '../../src/services/recoverDeliveries.js';
import { reviewPullRequest } from '../../src/services/reviewPullRequest.js';
import { resetAccessChanges } from '../../src/services/accessChanges.js';
import { Review } from '../../src/store/reviewModel.js';
import { API } from '../helpers/github.js';
import { startTestDb } from '../helpers/mongo.js';
import { answer } from '../helpers/reviewer.js';
import {
  HEAD_SHA,
  mockGroqByFile,
  mockPrFiles,
  mockReviewPost,
  sourceFile,
} from '../helpers/pipeline.js';
import { seedReview } from '../helpers/seed.js';
import { loadFixture, postWebhook } from '../helpers/webhook.js';

const NOW = new Date();
const minutesAgo = (m) => new Date(NOW - m * 60_000).toISOString();
const delivery = (id, guid, statusCode, event) => ({
  id,
  guid,
  event,
  status_code: statusCode,
  delivered_at: minutesAgo(5),
});

/** Serve GitHub's delivery log and record which deliveries the server asked to be redelivered. */
function mockDeliveryLog(deliveries) {
  const redelivered = [];
  nock(API).get('/app/hook/deliveries').query(true).reply(200, deliveries);
  for (const { id } of deliveries) {
    nock(API)
      .post(`/app/hook/deliveries/${id}/attempts`)
      .optionally()
      .reply(202, () => (redelivered.push(id), {}));
  }
  return redelivered;
}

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

describe('start-up recovery, end to end', () => {
  it('a delivery GitHub marked failed is redelivered, and the redelivery becomes a stored review', async () => {
    const redelivered = mockDeliveryLog([
      delivery(11, 'guid-failed', 502, 'pull_request'),
      delivery(12, 'guid-ok', 202, 'pull_request'),
    ]);

    // 1. start-up asks GitHub to send the failed one again, and only that one
    expect(await recoverMissedDeliveries(NOW)).toBe(1);
    expect(redelivered).toEqual([11]);
    expect(await Review.countDocuments()).toBe(0);

    // 2. GitHub sends it again: same delivery id, same payload, through the real route
    mockPrFiles([sourceFile('src/users.js')]);
    mockGroqByFile({
      'src/users.js': answer({ line: 2, severity: 'warning', category: 'bug', message: 'A bug.' }),
    });
    mockReviewPost();
    let pipeline;
    const app = createApp({ onReviewJob: (job) => (pipeline = reviewPullRequest(job)) });
    const res = await postWebhook(app, loadFixture('pull_request.opened'), {
      delivery: 'guid-failed',
    });
    expect(res.status).toBe(202);
    await pipeline;

    const review = await Review.findOne({ headSha: HEAD_SHA }).lean();
    expect(review).toMatchObject({
      status: 'completed',
      deliveryId: 'guid-failed',
      githubReviewId: 777,
    });
    expect(review.comments).toHaveLength(1);
  });

  it('does not redeliver a delivery that already succeeded', async () => {
    const redelivered = mockDeliveryLog([delivery(21, 'guid-fine', 200, 'pull_request')]);
    expect(await recoverMissedDeliveries(NOW)).toBe(0);
    expect(redelivered).toEqual([]);
  });

  it('redelivers a failed installation.deleted, and the redelivery deletes the stored reviews', async () => {
    await seedReview({ installationId: 555 });
    await seedReview({ installationId: 555 });
    const redelivered = mockDeliveryLog([delivery(31, 'guid-uninstall', 500, 'installation')]);
    expect(await recoverMissedDeliveries(NOW)).toBe(1);
    expect(redelivered).toEqual([31]);
    expect(await Review.countDocuments({ installationId: 555 })).toBe(2);

    const res = await postWebhook(
      createApp(),
      { action: 'deleted', installation: { id: 555 } },
      { event: 'installation', delivery: 'guid-uninstall' },
    );
    expect(res.status).toBe(200);
    expect(await Review.countDocuments({ installationId: 555 })).toBe(0);
  });
});
