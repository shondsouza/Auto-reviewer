import nock from 'nock';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Review } from '../../src/store/reviewModel.js';
import { createApp } from '../../src/app.js';
import { startTestDb } from '../helpers/mongo.js';
import { loadFixture, postWebhook } from '../helpers/webhook.js';
import { prFile } from '../helpers/github.js';
import { answer } from '../helpers/reviewer.js';
import {
  GEMINI_PATH,
  HEAD_SHA,
  mockGeminiDown,
  mockGroqByFile,
  mockPrFiles,
  mockPrHead,
  mockReviewPost,
  runWebhookToCompletion,
  sourceFile,
} from '../helpers/pipeline.js';
import { API } from '../helpers/github.js';
import { REVIEW_PATH } from '../helpers/pipeline.js';

const normalise = (text) => text.replace(/reviewed in \d+s/, 'reviewed in Ns');

let db;
beforeAll(async () => {
  db = await startTestDb();
});
afterAll(async () => {
  await db.stop();
});
beforeEach(async () => {
  await db.clear(); // every test uses the same commit SHA, so start each from an empty DB
});

describe('webhook to posted review (GitHub and LLM mocked)', () => {
  it('posts exactly the expected review for a PR with findings and skipped files', async () => {
    mockPrFiles([
      sourceFile('src/users.js'),
      sourceFile('src/orders.js'),
      prFile('package-lock.json'),
      prFile('logo.png', { patch: undefined, status: 'added' }),
    ]);
    mockGroqByFile({
      'src/users.js': answer(
        {
          line: 2,
          severity: 'critical',
          category: 'security',
          message: 'The query is built from user input, which allows SQL injection.',
          suggestion: 'Use a parameterised query.',
        },
        {
          line: 3,
          severity: 'info',
          category: 'performance',
          message: 'This runs a query inside a loop.',
          suggestion: '',
        },
      ),
      'src/orders.js': answer({
        line: 2,
        severity: 'warning',
        category: 'bug',
        message: 'save() is async but is not awaited.',
        suggestion: 'await save(x)',
      }),
    });
    mockGeminiDown();
    const post = mockReviewPost();

    const { response, outcome } = await runWebhookToCompletion();

    expect(response.status).toBe(202);
    expect(post.bodies).toHaveLength(1);
    expect({ ...post.bodies[0], body: normalise(post.bodies[0].body) }).toEqual({
      commit_id: HEAD_SHA,
      event: 'COMMENT',
      body: [
        '### 🛡️ AutoReviewer',
        'Reviewed 2 files and found 3 issues: 🔴 1 critical · 🟠 1 warning · 🔵 1 info',
        '<details><summary>Skipped 2 files</summary>\n\n- `package-lock.json`: lock file\n- `logo.png`: binary or image\n\n</details>',
        '<sub>Commit `9fceb02` reviewed in Ns with groq. AI-generated: verify before acting.</sub>',
      ].join('\n\n'),
      comments: [
        {
          path: 'src/users.js',
          line: 2,
          side: 'RIGHT',
          body: '**🔴 Critical · security · high confidence**\n\nThe query is built from user input, which allows SQL injection.\n\n**Suggestion:** Use a parameterised query.\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
        },
        {
          path: 'src/orders.js',
          line: 2,
          side: 'RIGHT',
          body: '**🟠 Warning · bug · high confidence**\n\nsave() is async but is not awaited.\n\n**Suggestion:** await save(x)\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
        },
        {
          path: 'src/users.js',
          line: 3,
          side: 'RIGHT',
          body: '**🔵 Info · performance · high confidence**\n\nThis runs a query inside a loop.\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
        },
      ],
    });
    expect(outcome).toMatchObject({
      status: 'completed',
      githubReviewId: 777,
      providers: ['groq'],
      totalFindings: 3,
      filesReviewed: [
        { path: 'src/users.js', provider: 'groq' },
        { path: 'src/orders.js', provider: 'groq' },
      ],
      filesSkipped: [
        { path: 'package-lock.json', reason: 'lock_file' },
        { path: 'logo.png', reason: 'binary' },
      ],
      filesFailed: [],
    });
  });

  it('posts a short "no significant issues" summary and no inline comments when the model finds nothing', async () => {
    mockPrFiles([sourceFile('src/clean.js')]);
    mockGroqByFile({});
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(post.bodies[0].body).toContain('✅ No significant issues found in the 1 file reviewed.');
    expect(post.bodies[0]).not.toHaveProperty('comments');
    expect(outcome).toMatchObject({ status: 'completed', comments: [], totalFindings: 0 });
  });

  it('keeps only the 5 most severe findings across files and says how many were cut', async () => {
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
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    const severities = post.bodies[0].comments.map((c) => c.body.match(/Critical|Warning|Info/)[0]);
    expect(severities).toEqual(['Critical', 'Critical', 'Critical', 'Warning', 'Warning']);
    expect(post.bodies[0].body).toContain('found 5 issues (the 5 most severe of 9)');
    expect(outcome.totalFindings).toBe(9);
    expect(outcome.comments).toHaveLength(5);
  });

  it('sends the code around the change, read at the reviewed commit', async () => {
    mockPrFiles([sourceFile('src/a.js')]);
    const contents = nock(API)
      .get('/repos/octocat/hello-world/contents/src%2Fa.js')
      .query({ ref: HEAD_SHA })
      .reply(200, "const head = 0;\nconst v0 = 0;\nconst v1 = 1;\nimport helper from './h.js';\n", {
        'content-type': 'application/vnd.github.raw+json; charset=utf-8',
      });
    let prompt;
    nock('https://api.groq.com')
      .post(
        '/openai/v1/chat/completions',
        (body) => ((prompt = body?.messages?.[1]?.content ?? prompt), true),
      )
      .reply(200, { choices: [{ message: { content: '{"comments":[]}' } }] });
    mockReviewPost();

    await runWebhookToCompletion();

    expect(contents.isDone()).toBe(true);
    expect(prompt).toContain("<context>\n4 | import helper from './h.js';\n</context>");
  });

  it('never reads or sends surrounding code of a private repository', async () => {
    const { reviewPullRequest } = await import('../../src/services/reviewPullRequest.js');
    mockPrFiles([sourceFile('src/a.js')]);
    const contents = nock(API)
      .get(/\/contents\//)
      .reply(200, 'secret');
    let prompt;
    nock('https://api.groq.com')
      .post(
        '/openai/v1/chat/completions',
        (body) => ((prompt = body?.messages?.[1]?.content ?? prompt), true),
      )
      .reply(200, { choices: [{ message: { content: '{"comments":[]}' } }] });
    mockReviewPost();
    let pipeline;
    const app = createApp({
      onReviewJob: (job) => (pipeline = reviewPullRequest({ ...job, repoPrivate: true })),
    });

    await postWebhook(app, loadFixture('pull_request.opened'));
    await pipeline;

    expect(prompt).toContain('<diff>');
    expect(prompt).not.toContain('<context>');
    expect(contents.isDone()).toBe(false);
    nock.cleanAll(); // the unused contents mock must not leak into the next test
  });

  it('drops hallucinated line numbers so GitHub never receives them', async () => {
    mockPrFiles([sourceFile('src/a.js')]);
    mockGroqByFile({
      'src/a.js': answer({ line: 2, message: 'real' }, { line: 57, message: 'invented' }),
    });
    const post = mockReviewPost();

    await runWebhookToCompletion();

    expect(post.bodies[0].comments.map((c) => c.line)).toEqual([2]);
  });

  it('posts nothing when every file is skipped', async () => {
    mockPrFiles([prFile('package-lock.json'), prFile('dist/app.min.js')]);
    const groq = mockGroqByFile({});
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(post.bodies).toHaveLength(0);
    expect(groq.requests).toBe(0);
    expect(outcome.status).toBe('completed');
    expect(outcome.filesSkipped).toHaveLength(2);
  });

  it('reports a partial review when one file could not be reviewed', async () => {
    mockPrFiles([sourceFile('good.js'), sourceFile('bad.js')]);
    mockGroqByFile({ 'good.js': answer({ line: 2, message: 'real' }), 'bad.js': { status: 401 } });
    mockGeminiDown();
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(outcome.status).toBe('partial');
    expect(outcome.filesFailed).toEqual([
      { path: 'bad.js', error: expect.stringMatching(/^all_providers_failed/) },
    ]);
    expect(post.bodies[0].body).toContain('1 file could not be reviewed');
    expect(post.bodies[0].comments).toHaveLength(1);
  });

  it('posts a failure notice instead of silence when no file could be reviewed', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': { status: 401 } });
    mockGeminiDown();
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(outcome).toMatchObject({
      status: 'failed',
      error: 'all_files_failed',
      githubReviewId: null,
    });
    expect(post.bodies[0].body).toContain('could not be completed');
    expect(post.bodies[0]).not.toHaveProperty('comments');
  });

  it('falls back to a summary-only review when GitHub rejects the inline comments', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': answer({ line: 2, message: 'real' }) });
    const bodies = [];
    nock(API)
      .post(REVIEW_PATH, (b) => (b && bodies.push(b), true))
      .reply(422, { message: 'Unprocessable' });
    nock(API)
      .post(REVIEW_PATH, (b) => (b && bodies.push(b), true))
      .reply(200, { id: 5, html_url: 'https://x' });

    const { outcome } = await runWebhookToCompletion();

    expect(bodies).toHaveLength(2);
    expect(bodies[1].body).toContain('`a.js:2`');
    expect(outcome).toMatchObject({ status: 'completed', githubReviewId: 5 });
  });

  it('never throws when GitHub fails, and still tries to tell the PR author', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': answer({ line: 2, message: 'real' }) });
    const post = mockReviewPost({ status: 403 });

    const { outcome } = await runWebhookToCompletion();

    expect(outcome).toMatchObject({ status: 'failed', error: 'github_error_403' });
    expect(post.bodies.at(-1).body).toContain('could not be completed');
  });

  it('never throws when listing the files fails', async () => {
    mockPrHead();
    nock(API)
      .get('/repos/octocat/hello-world/pulls/42/files')
      .query(true)
      .reply(404, { message: 'Not Found' });
    mockReviewPost({ status: 403 });

    const { outcome } = await runWebhookToCompletion();

    expect(outcome).toMatchObject({ status: 'failed', error: 'github_error_404' });
  });
});

describe('a push that lands while the job waits (the files endpoint has no ref)', () => {
  const NEWER_SHA = 'b'.repeat(40);

  it('ends the job as superseded: no files read, no LLM call, nothing posted', async () => {
    mockPrHead(NEWER_SHA);
    const files = nock(API)
      .get('/repos/octocat/hello-world/pulls/42/files')
      .query(true)
      .reply(200, []);
    const groq = mockGroqByFile({});
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(outcome).toMatchObject({ status: 'failed', error: 'superseded', githubReviewId: null });
    expect(files.isDone()).toBe(false);
    expect(groq.requests).toBe(0);
    expect(post.bodies).toHaveLength(0);
    // Stored as final, so the dashboard does not show it "in progress" forever.
    const stored = await Review.findOne({ headSha: HEAD_SHA }).lean();
    expect(stored).toMatchObject({ status: 'failed', error: 'superseded' });
  });

  it('compares the SHAs case-insensitively', async () => {
    mockPrHead(HEAD_SHA.toUpperCase());
    nock(API)
      .get('/repos/octocat/hello-world/pulls/42/files')
      .query(true)
      .reply(200, [sourceFile('a.js')]);
    mockGroqByFile({});
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(outcome.status).toBe('completed');
    expect(post.bodies).toHaveLength(1);
  });
});

describe('providers in the summary and the stored review', () => {
  const geminiNoFindings = () =>
    nock('https://generativelanguage.googleapis.com')
      .post(GEMINI_PATH)
      .times(50)
      .reply(200, {
        candidates: [
          {
            content: { role: 'model', parts: [{ text: '{"comments":[]}' }] },
            finishReason: 'STOP',
          },
        ],
      });

  it('names only the providers that reviewed a file, not one whose output was unusable', async () => {
    mockPrFiles([sourceFile('a.js'), sourceFile('b.js')]);
    // a.js: Groq answers with garbage (invalid_output, no fallback); b.js: Groq is down, Gemini reviews it.
    mockGroqByFile({ 'a.js': 'not json at all', 'b.js': { status: 401 } });
    geminiNoFindings();
    const post = mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(outcome.status).toBe('partial');
    expect(outcome.providers).toEqual(['gemini']);
    expect(post.bodies[0].body).toContain('with gemini.');
    expect(post.bodies[0].body).not.toContain('groq');
  });

  it('lists no provider when every file failed with unusable output', async () => {
    mockPrFiles([sourceFile('a.js')]);
    mockGroqByFile({ 'a.js': 'not json at all' });
    mockReviewPost();

    const { outcome } = await runWebhookToCompletion();

    expect(outcome).toMatchObject({ status: 'failed', error: 'all_files_failed', providers: [] });
    expect((await Review.findOne({ headSha: HEAD_SHA }).lean()).providers).toEqual([]);
  });
});
