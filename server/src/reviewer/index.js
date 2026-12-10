// Public surface of the reviewer module: the only place an LLM is called.
import { env } from '../config/env.js';
import { createReviewer } from './reviewDiff.js';
import { createGeminiProvider } from './providers/gemini.js';
import { createGroqProvider } from './providers/groq.js';

export { buildContext } from './context.js';
export { filterFiles } from './filter.js';
export { rankComments } from './rank.js';

/**
 * @typedef {Object} ReviewComment
 * @property {string} path
 * @property {number} line a line added in the PR
 * @property {'critical'|'warning'|'info'} severity
 * @property {'bug'|'security'|'error-handling'|'logic'|'performance'} category
 * @property {'high'|'medium'|'low'} [confidence] how sure the model is (absent on old reviews)
 * @property {string} message
 * @property {string} [suggestion]
 */

let reviewer;

/**
 * Review one file's diff. Hides the prompt, provider choice (Groq first, Gemini as
 * fallback), rate limiting, retries, output validation and line-number validation.
 * Never throws: on total failure it returns `{ comments: [], error }`.
 * @param {import('../github/files.js').FileDiff} fileDiff
 * @param {{ isPrivate?: boolean }} [options] private repositories only use approved providers
 * @returns {Promise<import('./reviewDiff.js').FileReviewResult>}
 */
export function reviewDiff(fileDiff, options) {
  reviewer ??= createReviewer({
    providers: [
      createGroqProvider({
        apiKey: env.GROQ_API_KEY,
        baseURL: env.GROQ_BASE_URL,
        model: env.GROQ_MODEL,
        timeoutMs: env.LLM_TIMEOUT_MS,
      }),
      createGeminiProvider({
        apiKey: env.GEMINI_API_KEY,
        model: env.GEMINI_MODEL,
        timeoutMs: env.LLM_TIMEOUT_MS,
      }),
    ],
    privateProviders: env.ALLOW_GEMINI_FOR_PRIVATE_REPOS ? ['groq', 'gemini'] : ['groq'],
    maxCommentsPerFile: env.MAX_COMMENTS_PER_FILE,
    minConfidence: env.MIN_CONFIDENCE,
    queueOptions: { maxAttempts: env.LLM_MAX_ATTEMPTS, minIntervalMs: env.LLM_MIN_INTERVAL_MS },
  });
  return reviewer(fileDiff, options);
}
