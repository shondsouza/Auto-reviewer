import nock from 'nock';
import { createApp } from '../../src/app.js';
import { API, mockInstallationToken, prFile } from './github.js';
import { loadFixture, postWebhook } from './webhook.js';

export const PR_PATH = '/repos/octocat/hello-world/pulls/42';
export const FILES_PATH = '/repos/octocat/hello-world/pulls/42/files';
export const REVIEW_PATH = '/repos/octocat/hello-world/pulls/42/reviews';
export const HEAD_SHA = '9fceb02d0ae598e95dc970b74767f19372d61af8';
export const GEMINI_PATH = /^\/v1beta\/models\/test-gemini-model:generateContent$/;

/**
 * Mock "get PR", which the pipeline reads before the files to check the PR still points at the
 * commit being reviewed. Pass another SHA to simulate a push that landed while the job waited.
 */
export function mockPrHead(sha = HEAD_SHA) {
  mockInstallationToken(987654);
  return nock(API).get(PR_PATH).reply(200, { number: 42, head: { sha } });
}

/** Mock "list PR files" (single page), and the PR read that precedes it (head = HEAD_SHA). */
export function mockPrFiles(files) {
  mockPrHead();
  return nock(API).get(FILES_PATH).query(true).reply(200, files);
}

/** A source file whose patch adds the given number of lines (new-file lines 2..n+1; line 1 is context). */
export function sourceFile(path, addedCount = 2) {
  const added = Array.from({ length: addedCount }, (_, i) => `+const v${i} = ${i};`).join('\n');
  return prFile(path, {
    patch: `@@ -1,1 +1,${addedCount + 1} @@\n const head = 0;\n${added}`,
    additions: addedCount,
  });
}

/**
 * Mock Groq: the reply depends on which file the request is about (found in the prompt).
 * A value is the model's text, or { status } for an HTTP error. Files not listed get "no findings".
 * @returns {{ requests: number }} how many requests Groq received (read it after the run)
 */
export function mockGroqByFile(replies) {
  const stats = { requests: 0 };
  const scope = nock('https://api.groq.com');
  const promptOf = (body) => body?.messages?.find((m) => m.role === 'user')?.content ?? '';
  const isAbout = (body, path) => promptOf(body).includes(`File: ${path}\n`);
  const respond = (reply) => () => {
    stats.requests++;
    if (typeof reply === 'object') return [reply.status, { error: { message: 'mock failure' } }];
    return [
      200,
      {
        choices: [
          { index: 0, finish_reason: 'stop', message: { role: 'assistant', content: reply } },
        ],
      },
    ];
  };

  for (const [path, reply] of Object.entries(replies)) {
    scope
      .post('/openai/v1/chat/completions', (body) => isAbout(body, path))
      .times(50)
      .reply(respond(reply));
  }
  scope
    .post(
      '/openai/v1/chat/completions',
      (body) => !Object.keys(replies).some((p) => isAbout(body, p)),
    )
    .times(50)
    .reply(respond('{"comments":[]}'));
  return stats;
}

/** Make Gemini (the fallback) fail with a non-retryable error. */
export function mockGeminiDown() {
  return nock('https://generativelanguage.googleapis.com')
    .post(GEMINI_PATH)
    .times(50)
    .reply(401, { error: { code: 401, message: 'mock failure' } });
}

/** Capture the body of the review POST and answer like GitHub. */
export function mockReviewPost({ status = 200 } = {}) {
  const captured = { bodies: [] };
  captured.scope = nock(API)
    // nock also runs this matcher for requests to other paths (their body is empty): skip those.
    .post(REVIEW_PATH, (body) => (body && captured.bodies.push(body), true))
    .times(status === 200 ? 1 : 3)
    .reply(
      status,
      status === 200
        ? {
            id: 777,
            html_url: 'https://github.com/octocat/hello-world/pull/42#pullrequestreview-777',
          }
        : { message: 'Unprocessable' },
    );
  return captured;
}

/**
 * Send the fixture webhook through the real app and wait for the review pipeline to finish.
 * @returns {Promise<{ response: object, outcome: object }>}
 */
export async function runWebhookToCompletion() {
  const { reviewPullRequest } = await import('../../src/services/reviewPullRequest.js');
  let pipeline;
  const app = createApp({ onReviewJob: (job) => (pipeline = reviewPullRequest(job)) });
  const response = await postWebhook(app, loadFixture('pull_request.opened'));
  return { response, outcome: await pipeline };
}
