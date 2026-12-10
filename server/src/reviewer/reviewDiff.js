import { logger } from '../config/logger.js';
import { createQueue } from '../queue/index.js';
import { normalizeComments } from './normalize.js';
import { parseLlmOutput } from './parseOutput.js';
import { buildMessages, buildRepairMessages } from './prompt.js';
import { ProviderError } from './providers/errors.js';

// If a provider says "retry in 10 minutes" (daily quota used up), waiting would stall the
// whole queue: fall back to the next provider instead of sleeping.
const MAX_RETRY_WAIT_MS = 30_000;

const isRetryable = (err) =>
  err instanceof ProviderError && err.retryable && (err.retryAfterMs ?? 0) <= MAX_RETRY_WAIT_MS;

/** Both attempts (original and repair) returned output we could not use. */
class InvalidOutputError extends Error {}

/**
 * Build a `reviewDiff` function. Each provider gets its own queue, so each respects its
 * own rate limit (spacing between requests) and retries 429/5xx/timeouts with backoff.
 * @param {{
 *   providers: import('./providers/gemini.js').Provider[],
 *   privateProviders?: string[],
 *   maxCommentsPerFile: number,
 *   minConfidence?: 'high'|'medium'|'low',
 *   keepRejected?: boolean,
 *   queueOptions?: Partial<Parameters<typeof createQueue>[0]>
 * }} options `providers` are tried in order; `privateProviders` names those allowed to see a
 *   private repository's code (default: all); findings less sure than `minConfidence` are dropped;
 *   `keepRejected` adds the discarded findings to the result (for the eval, never for production,
 *   because they quote code)
 * @returns {(fileDiff: import('../github/files.js').FileDiff, options?: { isPrivate?: boolean }) => Promise<FileReviewResult>}
 */
export function createReviewer({
  providers,
  maxCommentsPerFile,
  privateProviders,
  minConfidence = 'low',
  keepRejected = false,
  queueOptions = {},
}) {
  const lanes = providers.map((provider) => ({
    provider,
    queue: createQueue({ name: provider.name, isRetryable, ...queueOptions }),
  }));

  /** One provider: ask, validate, and on invalid output ask once more with the problem shown. */
  async function askProvider({ provider, queue }, messages) {
    const call = (msgs) => queue.add(() => provider.review(msgs));
    const first = await call(messages);
    let parsed = parseLlmOutput(first);
    if (parsed.ok) return parsed.comments;

    logger.warn(
      { provider: provider.name, problem: parsed.problem },
      'invalid LLM output, retrying once',
    );
    parsed = parseLlmOutput(await call(buildRepairMessages(messages, first, parsed.problem)));
    if (parsed.ok) return parsed.comments;
    throw new InvalidOutputError(parsed.problem);
  }

  return async function reviewDiff(fileDiff, { isPrivate = false } = {}) {
    const { path, addedLines } = fileDiff;
    const result = (fields) => ({ path, comments: [], provider: null, error: null, ...fields });

    if (addedLines.length === 0) return result({}); // deletions only: nothing to comment on

    const messages = buildMessages(fileDiff, { maxComments: maxCommentsPerFile });
    const failures = [];

    // A private repository's code only goes to providers the operator approved for it. If a
    // provider is not approved it is never called, even when the approved one has failed.
    const allowed =
      isPrivate && privateProviders
        ? lanes.filter((l) => privateProviders.includes(l.provider.name))
        : lanes;

    for (const lane of allowed) {
      const name = lane.provider.name;
      try {
        const raw = await askProvider(lane, messages);
        const { comments, rejected, dropped, unsure } = normalizeComments(raw, {
          path,
          addedLines,
          addedCode: new Map(
            fileDiff.lines.filter((l) => l.type === 'add').map((l) => [l.newLine, l.content]),
          ),
          limit: maxCommentsPerFile,
          minConfidence,
        });
        logger.info(
          { path, provider: name, comments: comments.length, dropped, unsure },
          'file reviewed',
        );
        return result({ comments, provider: name, ...(keepRejected && { rejected }) });
      } catch (err) {
        if (err instanceof InvalidOutputError) {
          // The model answered but badly twice: another provider would likely cost another
          // two requests of scarce quota, so drop this file's review and move on.
          logger.error(
            { path, provider: name, problem: err.message },
            'dropping file review: invalid LLM output',
          );
          return result({ provider: name, error: 'invalid_output' });
        }
        failures.push(err.message);
        logger.warn(
          { path, provider: name, reason: err instanceof ProviderError ? err.message : err.name },
          'provider failed',
        );
      }
    }

    logger.error({ path, failures }, 'dropping file review: all providers failed');
    return result({
      error:
        allowed.length < lanes.length
          ? `private_repo_provider_failed: ${failures.join('; ')}`
          : `all_providers_failed: ${failures.join('; ')}`,
    });
  };
}

/**
 * @typedef {Object} FileReviewResult
 * @property {string} path
 * @property {import('./index.js').ReviewComment[]} comments
 * @property {'groq'|'gemini'|null} provider which LLM served this file
 * @property {string|null} error set when the file could not be reviewed
 * @property {object[]} [rejected] discarded findings, only with `keepRejected` (eval)
 */
