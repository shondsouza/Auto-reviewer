import { describe, expect, it } from 'vitest';
import { createReviewer } from '../../src/reviewer/reviewDiff.js';
import {
  FAST_QUEUE,
  SAMPLE_PATCH,
  answer,
  fakeProvider,
  fileDiff,
  rateLimited,
  serverError,
  unauthorized,
} from '../helpers/reviewer.js';

const diff = () => fileDiff('src/users.js', SAMPLE_PATCH);
const reviewerWith = (...providers) =>
  createReviewer({ providers, maxCommentsPerFile: 3, queueOptions: FAST_QUEUE });

describe('reviewDiff', () => {
  it('returns validated comments with the path and the provider that served them', async () => {
    const groq = fakeProvider(
      'groq',
      answer({
        line: 2,
        severity: 'critical',
        category: 'security',
        message: 'SQL injection.',
        suggestion: 'Use placeholders.',
      }),
    );
    const result = await reviewerWith(groq)(diff());
    expect(result).toEqual({
      path: 'src/users.js',
      provider: 'groq',
      error: null,
      comments: [
        {
          path: 'src/users.js',
          line: 2,
          severity: 'critical',
          category: 'security',
          confidence: 'high',
          message: 'SQL injection.',
          suggestion: 'Use placeholders.',
        },
      ],
    });
    expect(groq.calls).toHaveLength(1);
  });

  it('returns no comments when the model finds nothing', async () => {
    const result = await reviewerWith(fakeProvider('groq', '{"comments":[]}'))(diff());
    expect(result).toMatchObject({ comments: [], provider: 'groq', error: null });
  });

  it('repairs malformed JSON with one retry that shows the model its mistake', async () => {
    const groq = fakeProvider('groq', '{"comments": [', answer({ line: 3 }));
    const result = await reviewerWith(groq)(diff());
    expect(result.comments).toHaveLength(1);
    expect(result.error).toBeNull();
    expect(groq.calls).toHaveLength(2);
    const repairMessages = groq.calls[1];
    expect(repairMessages.at(-2)).toEqual({ role: 'assistant', content: '{"comments": [' });
    expect(repairMessages.at(-1).content).toMatch(/not valid JSON/);
  });

  it('repairs output that is valid JSON but fails the schema', async () => {
    const groq = fakeProvider('groq', '{"comments":[{"line":2,"severity":"blocker"}]}', answer({}));
    expect((await reviewerWith(groq)(diff())).comments).toHaveLength(1);
  });

  it('gives up gracefully when the output is malformed twice, without calling the fallback', async () => {
    const groq = fakeProvider('groq', 'nope', 'still nope');
    const gemini = fakeProvider('gemini', answer({}));
    const result = await reviewerWith(groq, gemini)(diff());
    expect(result).toEqual({
      path: 'src/users.js',
      comments: [],
      provider: 'groq',
      error: 'invalid_output',
    });
    expect(groq.calls).toHaveLength(2);
    expect(gemini.calls).toHaveLength(0);
  });

  it('drops comments on lines that are not in the diff', async () => {
    const groq = fakeProvider(
      'groq',
      answer(
        { line: 2, message: 'real' },
        { line: 40, message: 'hallucinated' },
        { line: 1, message: 'context line' },
      ),
    );
    const result = await reviewerWith(groq)(diff());
    expect(result.comments.map((c) => c.message)).toEqual(['real']);
  });

  it('limits comments per file, keeping the most severe', async () => {
    const groq = fakeProvider(
      'groq',
      answer(
        { line: 2, severity: 'info', message: 'a' },
        { line: 3, severity: 'warning', message: 'b' },
        { line: 2, severity: 'critical', category: 'security', message: 'c' },
        { line: 3, severity: 'info', category: 'logic', message: 'd' },
      ),
    );
    const result = await createReviewer({
      providers: [groq],
      maxCommentsPerFile: 2,
      queueOptions: FAST_QUEUE,
    })(diff());
    expect(result.comments.map((c) => c.message)).toEqual(['c', 'b']);
  });

  it('skips the LLM entirely for a file with only deletions', async () => {
    const groq = fakeProvider('groq', answer({}));
    const result = await reviewerWith(groq)(fileDiff('old.js', '@@ -1,2 +0,0 @@\n-a\n-b'));
    expect(result).toEqual({ path: 'old.js', comments: [], provider: null, error: null });
    expect(groq.calls).toHaveLength(0);
  });

  describe('retries and fallback', () => {
    it('retries a rate-limited call on the same provider and succeeds', async () => {
      const groq = fakeProvider('groq', rateLimited('groq', 5), answer({}));
      const gemini = fakeProvider('gemini', answer({}));
      const result = await reviewerWith(groq, gemini)(diff());
      expect(result.provider).toBe('groq');
      expect(groq.calls).toHaveLength(2);
      expect(gemini.calls).toHaveLength(0);
    });

    it('falls back to Gemini when Groq stays rate limited after all attempts', async () => {
      const groq = fakeProvider('groq', rateLimited('groq', 2));
      const gemini = fakeProvider('gemini', answer({ line: 3, message: 'from gemini' }));
      const result = await reviewerWith(groq, gemini)(diff());
      expect(groq.calls).toHaveLength(3); // LLM_MAX_ATTEMPTS
      expect(result).toMatchObject({ provider: 'gemini', error: null });
      expect(result.comments[0].message).toBe('from gemini');
    });

    it('falls back on 5xx errors', async () => {
      const result = await reviewerWith(
        fakeProvider('groq', serverError('groq')),
        fakeProvider('gemini', answer({})),
      )(diff());
      expect(result.provider).toBe('gemini');
    });

    it('falls back immediately, without waiting, when the provider asks for a very long wait', async () => {
      const groq = fakeProvider('groq', rateLimited('groq', 10 * 60_000)); // daily quota used up
      const start = Date.now();
      const result = await reviewerWith(groq, fakeProvider('gemini', answer({})))(diff());
      expect(groq.calls).toHaveLength(1);
      expect(result.provider).toBe('gemini');
      expect(Date.now() - start).toBeLessThan(1000);
    });

    it('does not retry non-retryable errors such as a bad API key, but still falls back', async () => {
      const groq = fakeProvider('groq', unauthorized('groq'));
      const result = await reviewerWith(groq, fakeProvider('gemini', answer({})))(diff());
      expect(groq.calls).toHaveLength(1);
      expect(result.provider).toBe('gemini');
    });

    it('falls back when the repair call itself fails at the transport level', async () => {
      const groq = fakeProvider('groq', 'garbage', unauthorized('groq'));
      const result = await reviewerWith(groq, fakeProvider('gemini', answer({})))(diff());
      expect(result.provider).toBe('gemini');
    });

    it('returns an empty result with an error when every provider is down, and never throws', async () => {
      const result = await reviewerWith(
        fakeProvider('groq', serverError('groq')),
        fakeProvider('gemini', unauthorized('gemini')),
      )(diff());
      expect(result.comments).toEqual([]);
      expect(result.provider).toBeNull();
      expect(result.error).toMatch(
        /^all_providers_failed: groq request failed \(HTTP 503\); gemini request failed \(HTTP 401\)$/,
      );
    });

    it('survives a provider that throws something that is not a ProviderError', async () => {
      const groq = fakeProvider('groq', new TypeError('boom'));
      const result = await reviewerWith(groq)(diff());
      expect(result.error).toMatch(/all_providers_failed/);
    });
  });
});
