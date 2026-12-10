import mongoose from 'mongoose';
import nock from 'nock';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { connectDb } from '../../src/store/index.js';
import { Review } from '../../src/store/reviewModel.js';
import { answer } from '../helpers/reviewer.js';
import {
  HEAD_SHA,
  mockGeminiDown,
  mockGroqByFile,
  mockPrFiles,
  mockReviewPost,
  runWebhookToCompletion,
  sourceFile,
} from '../helpers/pipeline.js';
import { mockInstallationToken, prFile } from '../helpers/github.js';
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
});

const stored = () => Review.find().lean();

describe('the pipeline saves what it did', () => {
  it('saves a completed review with its comments, files, provider and timing', async () => {
    mockPrFiles([sourceFile('src/users.js'), prFile('package-lock.json')]);
    mockGroqByFile({
      'src/users.js': answer({
        line: 2,
        severity: 'critical',
        category: 'security',
        message: 'Injection.',
      }),
    });
    mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    const [review] = await stored();
    expect(await Review.countDocuments()).toBe(1);
    expect(review).toMatchObject({
      status: 'completed',
      repoFullName: 'octocat/hello-world',
      prNumber: 42,
      prTitle: 'Add user lookup endpoint',
      author: 'octocat',
      headSha: HEAD_SHA,
      installationId: 987654,
      providers: ['groq'],
      filesReviewed: [{ path: 'src/users.js', provider: 'groq' }],
      filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
      filesFailed: [],
      totalFindings: 1,
      githubReviewId: 777,
    });
    expect(review.comments).toEqual([
      {
        path: 'src/users.js',
        line: 2,
        severity: 'critical',
        category: 'security',
        confidence: 'high',
        message: 'Injection.',
        reactions: { up: 0, down: 0 },
      },
    ]);
    expect(review.durationMs).toBe(outcome.durationMs);
    expect(review.createdAt).toBeInstanceOf(Date);
  });

  it('saves totalFindings separately from the comments kept after the per-PR cut', async () => {
    mockPrFiles([sourceFile('a.js', 4), sourceFile('b.js', 4), sourceFile('c.js', 4)]);
    const three = (severity, category) =>
      answer(
        { line: 2, severity, category, message: `${severity} 1` },
        { line: 3, severity, category, message: `${severity} 2` },
        { line: 4, severity, category, message: `${severity} 3` },
      );
    mockGroqByFile({
      'a.js': three('info', 'bug'),
      'b.js': three('critical', 'security'),
      'c.js': three('warning', 'logic'),
    });
    mockReviewPost();

    await runWebhookToCompletion();

    const [review] = await stored();
    expect(review.totalFindings).toBe(9);
    expect(review.comments).toHaveLength(5);
  });

  it('saves a partial review with the files that failed', async () => {
    mockPrFiles([sourceFile('good.js'), sourceFile('bad.js')]);
    mockGroqByFile({ 'good.js': answer({ line: 2, message: 'real' }), 'bad.js': { status: 401 } });
    mockGeminiDown();
    mockReviewPost();

    await runWebhookToCompletion();

    const [review] = await stored();
    expect(review.status).toBe('partial');
    expect(review.filesFailed).toEqual([
      { path: 'bad.js', error: expect.stringMatching(/^all_providers_failed/) },
    ]);
  });

  it('saves a failed review with its reason when nothing could be reviewed', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': { status: 401 } });
    mockGeminiDown();
    mockReviewPost();

    await runWebhookToCompletion();

    expect(await stored()).toEqual([
      expect.objectContaining({ status: 'failed', error: 'all_files_failed' }),
    ]);
  });

  it('saves a review for a PR where every file was skipped, even though nothing was posted', async () => {
    mockPrFiles([prFile('package-lock.json'), prFile('dist/app.min.js')]);
    const post = mockReviewPost();

    await runWebhookToCompletion();

    expect(post.bodies).toHaveLength(0);
    const [review] = await stored();
    expect(review).toMatchObject({ status: 'completed', filesReviewed: [], comments: [] });
    expect(review.filesSkipped).toHaveLength(2);
  });
});

describe('idempotency', () => {
  it('does nothing for a second delivery of a commit that was already reviewed', async () => {
    mockPrFiles([sourceFile('a.js')]);
    const groq = mockGroqByFile({ 'a.js': answer({ line: 2, message: 'real' }) });
    const post = mockReviewPost();
    await runWebhookToCompletion();
    expect(groq.requests).toBe(1);

    // No mocks for the second run: any GitHub or LLM call would fail the test.
    const second = await runWebhookToCompletion();

    expect(second.outcome.status).toBe('skipped');
    expect(groq.requests).toBe(1);
    expect(post.bodies).toHaveLength(1);
    expect(await Review.countDocuments()).toBe(1);
  });

  it('retries a failed review when the same commit is delivered again', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': { status: 401 } });
    mockGeminiDown();
    mockReviewPost();
    expect((await runWebhookToCompletion()).outcome.status).toBe('failed');

    nock.cleanAll(); // forget the first run's "Groq is failing" mocks
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': answer({ line: 2, message: 'real' }) });
    mockReviewPost();
    const retry = await runWebhookToCompletion();

    expect(retry.outcome.status).toBe('completed');
    expect(await stored()).toEqual([expect.objectContaining({ status: 'completed', error: null })]);
  });
});

describe('database outage', () => {
  it('refuses to review (it could not prevent duplicates), says so on the PR, and never throws', async () => {
    mockInstallationToken(987654);
    const post = mockReviewPost();
    await mongoose.disconnect();
    try {
      const { outcome } = await runWebhookToCompletion();
      expect(outcome).toMatchObject({ status: 'failed', error: 'database_unavailable' });
      expect(post.bodies[0].body).toContain('could not be completed');
    } finally {
      await connectDb(db.uri);
    }
  });

  it('keeps the review on the PR and does not throw when saving the outcome fails', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': answer({ line: 2, message: 'real' }) });
    const post = mockReviewPost();
    // The bot posts first, then saves; break only the save by making the outcome invalid for the schema.
    const original = Review.updateOne;
    Review.updateOne = () => Promise.reject(new Error('write failed'));
    try {
      const { outcome } = await runWebhookToCompletion();
      expect(outcome.status).toBe('completed');
      expect(post.bodies).toHaveLength(1);
    } finally {
      Review.updateOne = original;
    }
  });
});
