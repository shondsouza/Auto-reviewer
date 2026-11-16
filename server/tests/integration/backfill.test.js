import nock from 'nock';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { backfillRepoIds } from '../../src/services/backfillRepoIds.js';
import { Review } from '../../src/store/reviewModel.js';
import { API, mockInstallationToken } from '../helpers/github.js';
import { startTestDb } from '../helpers/mongo.js';
import { seedReview } from '../helpers/seed.js';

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

describe('backfillRepoIds', () => {
  it('gives old reviews the repository id and privacy flag from GitHub, once per repository', async () => {
    await seedReview({ repoId: undefined, repoPrivate: undefined });
    await seedReview({ repoId: undefined, repoPrivate: undefined });
    mockInstallationToken(987654);
    const lookup = nock(API)
      .get('/repos/octocat/hello-world')
      .reply(200, { id: 1296269, private: true });

    expect(await backfillRepoIds()).toBe(2);
    expect(lookup.isDone()).toBe(true); // a single lookup covered both reviews
    const docs = await Review.find().lean();
    expect(docs.map((d) => [d.repoId, d.repoPrivate])).toEqual([
      [1296269, true],
      [1296269, true],
    ]);
  });

  it('leaves reviews that already have an id alone and makes no GitHub call for them', async () => {
    await seedReview({ repoId: 5 });
    const anyCall = nock(API).get(/.*/).reply(200, {});
    expect(await backfillRepoIds()).toBe(0);
    expect(anyCall.isDone()).toBe(false);
    expect((await Review.findOne().lean()).repoId).toBe(5);
  });

  it('leaves a repository hidden (no id) when GitHub cannot find it, and keeps going', async () => {
    await seedReview({
      repoId: undefined,
      repoFullName: 'gone/repo',
      owner: 'gone',
      repo: 'repo',
      installationId: 111,
    });
    await seedReview({ repoId: undefined });
    mockInstallationToken(111);
    nock(API).get('/repos/gone/repo').reply(404, { message: 'Not Found' });
    mockInstallationToken(987654);
    nock(API).get('/repos/octocat/hello-world').reply(200, { id: 1296269, private: false });

    expect(await backfillRepoIds()).toBe(1);
    const gone = await Review.findOne({ owner: 'gone' }).lean();
    expect(gone.repoId).toBeUndefined();
  });

  it('never throws, even when the database call fails', async () => {
    await db.stop();
    await expect(backfillRepoIds()).resolves.toBe(0);
    db = await startTestDb(); // restore for the remaining hooks
  });
});
