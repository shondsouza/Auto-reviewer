import { logger } from '../config/logger.js';

/**
 * Bare reason code from a stored error string such as "all_providers_failed: groq request
 * failed (HTTP 500)": everything after the first colon is dropped, so no detail travels with it.
 * @param {string|null|undefined} error
 * @returns {string}
 */
export function reasonCode(error) {
  if (!error) return 'unexpected_error';
  const code = String(error).split(':')[0].trim();
  return /^[a-z0-9_]{1,60}$/.test(code) ? code : 'unexpected_error';
}

/**
 * Loggable summary of a thrown error: its class and HTTP status only. Never the message or the
 * object itself, because Octokit and SDK errors can carry the request body (review text that may
 * quote code) or provider text.
 * @param {any} err anything that was thrown
 */
export function safeError(err) {
  return {
    errorName: typeof err?.name === 'string' ? err.name : 'Error',
    ...(typeof err?.status === 'number' && { status: err.status }),
  };
}

/** Fields every failure line carries, so failures can be searched by installation, repo or reason. */
const ids = (job) => ({
  installationId: job.installationId,
  repoId: job.repoId,
  repo: `${job.owner}/${job.repo}`,
  pr: job.prNumber,
  deliveryId: job.deliveryId,
});

/** One error line for a review that failed as a whole. */
export function logReviewFailed(job, error) {
  logger.error({ ...ids(job), reason: reasonCode(error) }, 'review failed');
}

/** One warning line per file that could not be reviewed (in a failed or a partial review). */
export function logFileFailures(job, filesFailed) {
  for (const f of filesFailed) {
    logger.warn({ ...ids(job), reason: reasonCode(f.error) }, 'file could not be reviewed');
  }
}
