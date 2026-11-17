import nock from 'nock';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../../src/config/logger.js';
import { reasonCode, safeError } from '../../src/services/failureLog.js';
import { startTestDb } from '../helpers/mongo.js';
import { prFile } from '../helpers/github.js';
import { answer } from '../helpers/reviewer.js';
import {
  GEMINI_PATH,
  mockGroqByFile,
  mockPrFiles,
  mockReviewPost,
  runWebhookToCompletion,
  sourceFile,
} from '../helpers/pipeline.js';

const SECRET = 'sk-SECRET-should-never-be-logged';
const CODE_SECRET = 'const apiKey = "hunter2-CODE-SECRET";';

describe('reasonCode / safeError', () => {
  it('keeps only the bare code', () => {
    expect(reasonCode('all_providers_failed: groq request failed (HTTP 500); gemini x')).toBe(
      'all_providers_failed',
    );
    expect(reasonCode('invalid_output')).toBe('invalid_output');
    expect(reasonCode('github_error_404')).toBe('github_error_404');
    expect(reasonCode(null)).toBe('unexpected_error');
    expect(reasonCode('Some free text with spaces')).toBe('unexpected_error');
  });

  it('safeError exposes the class and status, never the message or request', () => {
    const err = Object.assign(new Error(`boom ${SECRET}`), {
      status: 502,
      request: { body: SECRET },
    });
    expect(safeError(err)).toEqual({ errorName: 'Error', status: 502 });
  });
});

describe('structured failure logs', () => {
  let db;
  let lines;
  beforeAll(async () => {
    db = await startTestDb();
  });
  afterAll(async () => {
    await db.stop();
  });
  beforeEach(async () => {
    await db.clear();
    lines = [];
    for (const level of ['info', 'warn', 'error', 'debug']) {
      vi.spyOn(logger, level).mockImplementation((obj, msg) => {
        lines.push({ level, obj, msg });
      });
    }
  });
  afterEach(() => vi.restoreAllMocks());

  const everything = () => JSON.stringify(lines);
  const failureLines = () => lines.filter((l) => l.obj?.reason && l.obj?.repoId !== undefined);

  it('logs one failed-review line with ids and a reason code, and leaks nothing', async () => {
    mockPrFiles([prFile('src/a.js', { patch: `@@ -1,1 +1,2 @@\n x\n+${CODE_SECRET}` })]);
    nock('https://api.groq.com')
      .post('/openai/v1/chat/completions')
      .times(50)
      .reply(500, { error: { message: `upstream said ${SECRET}` } });
    nock('https://generativelanguage.googleapis.com')
      .post(GEMINI_PATH)
      .times(50)
      .reply(500, { error: { code: 500, message: `gemini said ${SECRET}` } });
    mockReviewPost();

    const { outcome } = await runWebhookToCompletion();
    expect(outcome.status).toBe('failed');

    const failed = failureLines().filter((l) => l.msg === 'review failed');
    expect(failed).toHaveLength(1);
    expect(failed[0].level).toBe('error');
    expect(failed[0].obj).toEqual({
      installationId: 987654,
      repoId: 1296269,
      repo: 'octocat/hello-world',
      pr: 42,
      deliveryId: 'd-1',
      reason: 'all_files_failed',
    });
    const files = failureLines().filter((l) => l.msg === 'file could not be reviewed');
    expect(files).toHaveLength(1);
    expect(files[0].obj.reason).toBe('all_providers_failed');

    expect(everything()).not.toContain(SECRET);
    expect(everything()).not.toContain('hunter2');
  });

  it('logs a warning per failed file in a partial review, with no review-level error', async () => {
    mockPrFiles([sourceFile('src/ok.js'), sourceFile('src/bad.js')]);
    const ok = answer({ line: 2, severity: 'warning', category: 'bug', message: 'Fine.' });
    mockGroqByFile({ 'src/ok.js': ok, 'src/bad.js': 'not json at all' });
    nock('https://generativelanguage.googleapis.com').post(GEMINI_PATH).times(50).reply(401, {});
    mockReviewPost();

    const { outcome } = await runWebhookToCompletion();
    expect(outcome.status).toBe('partial');
    expect(failureLines().filter((l) => l.msg === 'review failed')).toHaveLength(0);
    const files = failureLines().filter((l) => l.msg === 'file could not be reviewed');
    expect(files).toHaveLength(1);
    expect(files[0].level).toBe('warn');
    expect(files[0].obj).toMatchObject({ installationId: 987654, repoId: 1296269, pr: 42 });
    expect(files[0].obj.reason).toBe('invalid_output');
    expect(everything()).not.toContain('not json at all');
  });
});
