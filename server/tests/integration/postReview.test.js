import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { formatCommentBody, postReview } from '../../src/github/review.js';
import { API, mockInstallationToken } from '../helpers/github.js';
import { HEAD_SHA, REVIEW_PATH } from '../helpers/pipeline.js';

const params = {
  installationId: 987654,
  owner: 'octocat',
  repo: 'hello-world',
  prNumber: 42,
  headSha: HEAD_SHA,
  body: 'SUMMARY',
};
const comment = (over = {}) => ({
  path: 'src/a.js',
  line: 2,
  severity: 'critical',
  category: 'security',
  message: 'Injectable.',
  suggestion: 'Use placeholders.',
  ...over,
});
const ok = { id: 777, html_url: 'https://github.com/o/r/pull/42#pullrequestreview-777' };

describe('formatCommentBody', () => {
  it('shows severity, category, message and suggestion', () => {
    expect(formatCommentBody(comment())).toBe(
      '**🔴 Critical · security**\n\nInjectable.\n\n**Suggestion:** Use placeholders.\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
    );
  });
  it('omits the suggestion section when there is none', () => {
    expect(
      formatCommentBody(
        comment({ suggestion: undefined, severity: 'info', category: 'performance' }),
      ),
    ).toBe(
      '**🔵 Info · performance**\n\nInjectable.\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
    );
  });
});

describe('postReview', () => {
  it('posts a COMMENT review pinned to the reviewed commit with RIGHT-side line comments', async () => {
    mockInstallationToken(987654);
    let body;
    nock(API, { reqheaders: { authorization: 'token ghs_faketoken' } })
      .post(REVIEW_PATH, (b) => ((body = b), true))
      .reply(200, ok);

    const result = await postReview({
      ...params,
      comments: [
        comment(),
        comment({
          path: 'src/b.js',
          line: 9,
          severity: 'warning',
          category: 'bug',
          suggestion: undefined,
          message: 'No await.',
        }),
      ],
    });

    expect(result).toEqual({ reviewId: 777, htmlUrl: ok.html_url, inline: true });
    expect(body).toEqual({
      commit_id: HEAD_SHA,
      event: 'COMMENT',
      body: 'SUMMARY',
      comments: [
        {
          path: 'src/a.js',
          line: 2,
          side: 'RIGHT',
          body: '**🔴 Critical · security**\n\nInjectable.\n\n**Suggestion:** Use placeholders.\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
        },
        {
          path: 'src/b.js',
          line: 9,
          side: 'RIGHT',
          body: '**🟠 Warning · bug**\n\nNo await.\n\n<sub>Was this helpful? React with 👍 or 👎.</sub>',
        },
      ],
    });
  });

  it('sends no comments array when there are no findings', async () => {
    mockInstallationToken(987654);
    let body;
    nock(API)
      .post(REVIEW_PATH, (b) => ((body = b), true))
      .reply(200, ok);
    const result = await postReview({ ...params, comments: [] });
    expect(body).toEqual({ commit_id: HEAD_SHA, event: 'COMMENT', body: 'SUMMARY' });
    expect(result.inline).toBe(false);
  });

  it('retries as a summary-only review listing the findings when GitHub answers 422', async () => {
    mockInstallationToken(987654);
    const bodies = [];
    nock(API)
      .post(REVIEW_PATH, (b) => (bodies.push(b), true))
      .reply(422, { message: 'Unprocessable Entity' });
    nock(API)
      .post(REVIEW_PATH, (b) => (bodies.push(b), true))
      .reply(200, ok);

    const result = await postReview({ ...params, comments: [comment()] });

    expect(result).toEqual({ reviewId: 777, htmlUrl: ok.html_url, inline: false });
    expect(bodies[0].comments).toHaveLength(1);
    expect(bodies[1]).not.toHaveProperty('comments');
    expect(bodies[1].body).toContain('SUMMARY');
    expect(bodies[1].body).toContain('`src/a.js:2` 🔴 Critical · security: Injectable.');
  });

  it('rethrows other GitHub errors', async () => {
    mockInstallationToken(987654);
    nock(API).post(REVIEW_PATH).reply(403, { message: 'Resource not accessible by integration' });
    await expect(postReview({ ...params, comments: [comment()] })).rejects.toMatchObject({
      status: 403,
    });
  });

  it('rethrows a 422 when there were no inline comments to blame', async () => {
    mockInstallationToken(987654);
    nock(API).post(REVIEW_PATH).reply(422, { message: 'Unprocessable' });
    await expect(postReview({ ...params, comments: [] })).rejects.toMatchObject({ status: 422 });
  });
});
