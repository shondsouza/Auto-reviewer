import { parsePatch } from '../../src/github/patch.js';
import { ProviderError } from '../../src/reviewer/providers/errors.js';

/** Build a FileDiff from a raw patch, the way getPullRequestFiles does. */
export function fileDiff(path, patch) {
  return { path, status: 'modified', additions: 1, deletions: 0, patch, ...parsePatch(patch) };
}

// New-file lines: 1 context, 2 added, 3 added, 4 context
export const SAMPLE_PATCH =
  '@@ -1,2 +1,4 @@\n const a = 1;\n+const rows = await db.query("SELECT * FROM t WHERE id=" + id);\n+res.json(rows);\n export {};';

/** A well-formed model answer. */
export function answer(...comments) {
  return JSON.stringify({
    comments: comments.map((c) => ({
      line: 2,
      severity: 'warning',
      category: 'bug',
      confidence: 'high',
      message: 'Something is wrong.',
      evidence: 'const', // quoted from the added lines of SAMPLE_PATCH and sourceFile()
      suggestion: '',
      ...c,
    })),
  });
}

/**
 * A scripted provider: each call returns the next item (string = model text, Error = thrown).
 * The last item repeats if calls outnumber items.
 */
export function fakeProvider(name, ...script) {
  const calls = [];
  return {
    name,
    calls,
    async review(messages) {
      calls.push(messages);
      const next = script[Math.min(calls.length - 1, script.length - 1)];
      if (next instanceof Error) throw next;
      return next;
    },
  };
}

export const rateLimited = (provider, retryAfterMs) =>
  new ProviderError(provider, { status: 429, retryAfterMs });
export const serverError = (provider) => new ProviderError(provider, { status: 503 });
export const unauthorized = (provider) => new ProviderError(provider, { status: 401 });

/** Fast queue settings so retry tests do not sleep for seconds. */
export const FAST_QUEUE = { maxAttempts: 3, baseDelayMs: 2, minIntervalMs: 0 };
