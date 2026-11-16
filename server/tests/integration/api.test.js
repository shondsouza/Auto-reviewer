import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { startTestDb } from '../helpers/mongo.js';
import { comment, daysAgo, seedReview } from '../helpers/seed.js';

let db;
let app;
beforeAll(async () => {
  db = await startTestDb();
  // Logged-out visitors read the public demo repositories; these tests seed reviews in two of them.
  app = createApp({
    isDbConnected: () => true,
    demoRepos: ['octocat/hello-world', 'octocat/spoon-knife'],
  });
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear();
});

describe('GET /api/reviews', () => {
  it('returns an empty page when there are no reviews', async () => {
    const res = await request(app).get('/api/reviews');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: [],
      pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
    });
  });

  it('returns the list shape: counts instead of full comments, newest first', async () => {
    await seedReview({ prTitle: 'older', createdAt: daysAgo(2) });
    await seedReview({
      prTitle: 'newer',
      createdAt: daysAgo(1),
      providers: ['groq', 'gemini'],
      filesSkipped: [],
      comments: [comment('critical', 'security'), comment('warning'), comment('warning', 'logic')],
    });

    const res = await request(app).get('/api/reviews');

    expect(res.body.data.map((r) => r.prTitle)).toEqual(['newer', 'older']);
    expect(res.body.data[0]).toEqual({
      id: expect.stringMatching(/^[0-9a-f]{24}$/),
      repoFullName: 'octocat/hello-world',
      prNumber: expect.any(Number),
      prTitle: 'newer',
      prUrl: expect.stringContaining('https://github.com/octocat/hello-world/pull/'),
      author: 'octocat',
      headSha: expect.stringMatching(/^[0-9a-f]{40}$/),
      status: 'completed',
      providers: ['groq', 'gemini'],
      durationMs: 8000,
      filesReviewedCount: 1,
      filesSkippedCount: 0,
      severityCounts: { critical: 1, warning: 2, info: 0 },
      createdAt: expect.any(String),
      demo: true,
    });
    // The list never ships comment text or internal ids.
    expect(JSON.stringify(res.body)).not.toMatch(/issue|installationId|secret-delivery/);
  });

  it('includes reviews that are still in progress', async () => {
    await seedReview({ status: 'in_progress' });
    const res = await request(app).get('/api/reviews');
    expect(res.body.data[0].status).toBe('in_progress');
  });

  it('paginates with page and limit', async () => {
    for (let i = 0; i < 5; i++) await seedReview({ prTitle: `r${i}`, createdAt: daysAgo(10 - i) });

    const p1 = await request(app).get('/api/reviews?limit=2&page=1');
    const p3 = await request(app).get('/api/reviews?limit=2&page=3');
    const p4 = await request(app).get('/api/reviews?limit=2&page=4');

    expect(p1.body.data.map((r) => r.prTitle)).toEqual(['r4', 'r3']);
    expect(p1.body.pagination).toEqual({ page: 1, limit: 2, total: 5, totalPages: 3 });
    expect(p3.body.data.map((r) => r.prTitle)).toEqual(['r0']);
    expect(p4.body.data).toEqual([]);
  });

  it('paginates stably when reviews share a timestamp', async () => {
    const same = daysAgo(1);
    for (let i = 0; i < 4; i++) await seedReview({ prTitle: `t${i}`, createdAt: same });
    const a = await request(app).get('/api/reviews?limit=2&page=1');
    const b = await request(app).get('/api/reviews?limit=2&page=2');
    const titles = [...a.body.data, ...b.body.data].map((r) => r.prTitle);
    expect(new Set(titles).size).toBe(4);
  });

  it('filters by repo', async () => {
    await seedReview({ repoFullName: 'octocat/hello-world' });
    await seedReview({ repoFullName: 'octocat/spoon-knife', repo: 'spoon-knife' });
    const res = await request(app).get('/api/reviews?repo=octocat/spoon-knife');
    expect(res.body.data.map((r) => r.repoFullName)).toEqual(['octocat/spoon-knife']);
    expect(res.body.pagination.total).toBe(1);
  });

  it('filters by severity: reviews with at least one comment of that severity', async () => {
    await seedReview({
      prTitle: 'has critical',
      comments: [comment('critical', 'security'), comment('info')],
    });
    await seedReview({ prTitle: 'only info', comments: [comment('info')] });
    await seedReview({ prTitle: 'clean', comments: [] });

    const res = await request(app).get('/api/reviews?severity=critical');

    expect(res.body.data.map((r) => r.prTitle)).toEqual(['has critical']);
    // The review is returned whole: counts still include its other comments.
    expect(res.body.data[0].severityCounts).toEqual({ critical: 1, warning: 0, info: 1 });
  });

  it('combines filters and treats empty values as "no filter"', async () => {
    await seedReview({ repoFullName: 'octocat/hello-world', comments: [comment('warning')] });
    await seedReview({
      repoFullName: 'octocat/spoon-knife',
      repo: 'spoon-knife',
      comments: [comment('warning')],
    });
    const both = await request(app).get('/api/reviews?repo=octocat/hello-world&severity=warning');
    const blank = await request(app).get('/api/reviews?repo=&severity=');
    expect(both.body.data).toHaveLength(1);
    expect(blank.body.data).toHaveLength(2);
  });

  it.each([
    ['page=0', 'page'],
    ['page=abc', 'page'],
    ['page=1.5', 'page'],
    ['limit=0', 'limit'],
    ['limit=51', 'limit'],
    ['severity=blocker', 'severity'],
    ['repo=not-a-repo', 'repo'],
    ['repo=a/b/c', 'repo'],
    ['repo=a/b&repo=c/d', 'repo'],
  ])('rejects invalid query %s with a 400 naming the field', async (qs, field) => {
    const res = await request(app).get(`/api/reviews?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });

  it('cannot be used for MongoDB operator injection: nested query syntax stays an inert parameter', async () => {
    await seedReview({ repoFullName: 'octocat/hello-world' });
    await seedReview({ repoFullName: 'octocat/spoon-knife', repo: 'spoon-knife' });
    // If this were parsed into { repo: { $ne: 'x' } } it would be a filter; it must do nothing.
    const res = await request(app).get('/api/reviews?repo[$ne]=octocat/hello-world');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
  });

  it('ignores unknown query parameters', async () => {
    expect((await request(app).get('/api/reviews?foo=bar')).status).toBe(200);
  });
});

describe('GET /api/reviews/:id', () => {
  it('returns the full review without internal fields', async () => {
    const id = await seedReview({
      prTitle: 'Add lookup',
      totalFindings: 4,
      filesFailed: [{ path: 'bad.js', error: 'invalid_output' }],
      comments: [comment('critical', 'security', { suggestion: 'Parameterise.' })],
    });

    const res = await request(app).get(`/api/reviews/${id}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id,
      repoFullName: 'octocat/hello-world',
      prTitle: 'Add lookup',
      status: 'completed',
      providers: ['groq'],
      durationMs: 8000,
      filesReviewed: [{ path: 'src/a.js', provider: 'groq' }],
      filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
      filesFailed: [{ path: 'bad.js', error: 'invalid_output' }],
      totalFindings: 4,
      comments: [
        {
          path: 'src/a.js',
          line: 2,
          severity: 'critical',
          category: 'security',
          message: 'critical security issue',
          suggestion: 'Parameterise.',
        },
      ],
    });
    expect(res.body.data).not.toHaveProperty('installationId');
    expect(res.body.data).not.toHaveProperty('deliveryId');
    expect(res.body.data).not.toHaveProperty('_id');
  });

  it('returns 404 for an unknown id', async () => {
    const res = await request(app).get(`/api/reviews/${'0'.repeat(24)}`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it.each(['abc', '12345', 'g'.repeat(24), '0'.repeat(25)])(
    'rejects the malformed id %s with 400',
    async (id) => {
      const res = await request(app).get(`/api/reviews/${id}`);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    },
  );
});

describe('GET /api/stats', () => {
  it('returns zeros and a full 30-day series when there is no data', async () => {
    const res = await request(app).get('/api/stats');
    const { data } = res.body;
    expect(res.status).toBe(200);
    expect(data.totals).toEqual({ reviews: 0, comments: 0, repos: 0 });
    expect(data.bySeverity).toEqual({ critical: 0, warning: 0, info: 0 });
    expect(data.byCategory).toEqual({
      bug: 0,
      security: 0,
      'error-handling': 0,
      logic: 0,
      performance: 0,
    });
    expect(data.reviewsPerDay).toHaveLength(30);
    expect(data.reviewsPerDay.every((d) => d.count === 0)).toBe(true);
    expect(data.repos).toEqual([]);
  });

  it('aggregates totals, severities, categories and repos', async () => {
    await seedReview({ comments: [comment('critical', 'security'), comment('warning', 'bug')] });
    await seedReview({
      repoFullName: 'octocat/spoon-knife',
      repo: 'spoon-knife',
      comments: [comment('warning', 'logic'), comment('info', 'performance')],
    });

    const { data } = (await request(app).get('/api/stats')).body;

    expect(data.totals).toEqual({ reviews: 2, comments: 4, repos: 2 });
    expect(data.bySeverity).toEqual({ critical: 1, warning: 2, info: 1 });
    expect(data.byCategory).toEqual({
      bug: 1,
      security: 1,
      'error-handling': 0,
      logic: 1,
      performance: 1,
    });
    expect(data.repos).toEqual(['octocat/hello-world', 'octocat/spoon-knife']);
  });

  it('ignores reviews that are still in progress', async () => {
    await seedReview({ status: 'in_progress', comments: [comment('critical')] });
    const { data } = (await request(app).get('/api/stats')).body;
    expect(data.totals).toEqual({ reviews: 0, comments: 0, repos: 0 });
  });

  it('counts failed and partial reviews as reviews', async () => {
    await seedReview({ status: 'failed' });
    await seedReview({ status: 'partial' });
    expect((await request(app).get('/api/stats')).body.data.totals.reviews).toBe(2);
  });

  it('buckets reviews per UTC day, oldest first, ending today, zero-filled', async () => {
    await seedReview({ createdAt: daysAgo(0) });
    await seedReview({ createdAt: daysAgo(0, new Date(), 1) });
    await seedReview({ createdAt: daysAgo(3) });
    await seedReview({ createdAt: daysAgo(29) });

    const { reviewsPerDay } = (await request(app).get('/api/stats')).body.data;

    const day = (n) => daysAgo(n).toISOString().slice(0, 10);
    expect(reviewsPerDay).toHaveLength(30);
    expect(reviewsPerDay[0]).toEqual({ date: day(29), count: 1 });
    expect(reviewsPerDay[26]).toEqual({ date: day(3), count: 1 });
    expect(reviewsPerDay[29]).toEqual({ date: day(0), count: 2 });
    expect(reviewsPerDay.map((d) => d.date)).toEqual([...reviewsPerDay.map((d) => d.date)].sort());
    expect(reviewsPerDay.reduce((n, d) => n + d.count, 0)).toBe(4);
  });

  it('keeps old reviews in the totals but outside the 30-day chart', async () => {
    await seedReview({ createdAt: daysAgo(45), comments: [comment('info')] });
    const { data } = (await request(app).get('/api/stats')).body;
    expect(data.totals).toEqual({ reviews: 1, comments: 1, repos: 1 });
    expect(data.reviewsPerDay.reduce((n, d) => n + d.count, 0)).toBe(0);
  });
});

describe('CORS and errors', () => {
  it('allows the dashboard origin', async () => {
    const res = await request(app).get('/api/stats').set('Origin', 'http://localhost:5173');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });

  it('does not allow other origins', async () => {
    const res = await request(app).get('/api/stats').set('Origin', 'https://evil.example');
    expect(res.status).toBe(200); // CORS is enforced by browsers, not the server
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('answers the preflight request for the dashboard origin only', async () => {
    const ok = await request(app)
      .options('/api/reviews')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'GET');
    const bad = await request(app)
      .options('/api/reviews')
      .set('Origin', 'https://evil.example')
      .set('Access-Control-Request-Method', 'GET');
    expect(ok.status).toBe(204);
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns a JSON 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('does not expose write methods', async () => {
    expect((await request(app).post('/api/reviews').send({})).status).toBe(404);
    expect((await request(app).delete('/api/reviews/' + '0'.repeat(24))).status).toBe(404);
  });
});
