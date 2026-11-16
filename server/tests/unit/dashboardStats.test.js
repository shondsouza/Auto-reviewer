import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { getStats } from '../../src/services/dashboard.js';
import { startTestDb } from '../helpers/mongo.js';
import { seedReview } from '../helpers/seed.js';

const access = { repoIds: [1296269], demoRepos: [] };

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

describe('getStats day window', () => {
  const now = new Date('2026-11-16T23:59:59.000Z');

  it('covers exactly the 30 UTC days ending on the day of `now`', async () => {
    const { reviewsPerDay } = await getStats(access, now);
    expect(reviewsPerDay[0].date).toBe('2026-10-18');
    expect(reviewsPerDay[29].date).toBe('2026-11-16');
  });

  it('puts reviews on the right side of a UTC midnight', async () => {
    await seedReview({ createdAt: new Date('2026-11-15T23:59:59.000Z') });
    await seedReview({ createdAt: new Date('2026-11-16T00:00:00.000Z') });
    const { reviewsPerDay } = await getStats(access, now);
    expect(reviewsPerDay.find((d) => d.date === '2026-11-15').count).toBe(1);
    expect(reviewsPerDay.find((d) => d.date === '2026-11-16').count).toBe(1);
  });

  it('includes the first day of the window and excludes the day before it', async () => {
    await seedReview({ createdAt: new Date('2026-10-18T00:00:00.000Z') });
    await seedReview({ createdAt: new Date('2026-10-17T23:59:59.000Z') });
    const { reviewsPerDay, totals } = await getStats(access, now);
    expect(reviewsPerDay[0]).toEqual({ date: '2026-10-18', count: 1 });
    expect(totals.reviews).toBe(2);
  });
});
