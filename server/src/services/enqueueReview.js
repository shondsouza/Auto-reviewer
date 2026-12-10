import { createQueue } from '../queue/index.js';
import { logger } from '../config/logger.js';
import {
  deleteReviewJob,
  listReviewJobs,
  releaseInterruptedClaim,
  saveReviewJob,
  startReviewJob,
} from '../store/index.js';
import { logReviewFailed, safeError } from './failureLog.js';
import { reviewPullRequest } from './reviewPullRequest.js';

/**
 * @typedef {Object} ReviewJob
 * @property {string} deliveryId X-GitHub-Delivery header
 * @property {number} installationId
 * @property {number} repoId GitHub's numeric repository id; access control is by id, not name
 * @property {boolean} repoPrivate
 * @property {string} owner
 * @property {string} repo
 * @property {number} prNumber
 * @property {string} prTitle
 * @property {string} prUrl
 * @property {string} author
 * @property {string} headSha
 */

// A job started this many times without finishing is assumed to be what kills the process.
export const MAX_JOB_ATTEMPTS = 3;

// One PR at a time, so a burst of webhooks cannot stampede the LLM free-tier limits.
const reviewQueue = createQueue({ name: 'review', concurrency: 1 });

/**
 * Run one stored job: count the start, review, then forget the job whatever the outcome.
 * If the process dies part-way, the stored job is picked up again at the next start-up.
 */
async function runJob(job) {
  const where = { deliveryId: job.deliveryId };
  let attempt = 1;
  try {
    attempt = await startReviewJob(job.deliveryId);
  } catch (err) {
    // The review claim needs the database too and will report the failure properly.
    logger.warn({ ...where, ...safeError(err) }, 'could not record review job start');
  }
  if (attempt === null) {
    logger.info(where, 'review job was removed before it started, skipping');
    return;
  }
  if (attempt > MAX_JOB_ATTEMPTS) {
    logger.error({ ...where, attempts: attempt - 1 }, 'review job gave up after repeated crashes');
    logReviewFailed(job, 'gave_up_after_crashes');
  } else {
    await reviewPullRequest(job);
  }
  try {
    await deleteReviewJob(job.deliveryId);
  } catch (err) {
    // Harmless: a leftover job is retried at start-up, and the review claim stops a second review.
    logger.warn({ ...where, ...safeError(err) }, 'could not delete finished review job');
  }
}

function schedule(job) {
  reviewQueue
    .add(() => runJob(job))
    .catch((err) => {
      // reviewPullRequest is meant never to throw; this is the last safety net against unhandled rejections.
      logger.error({ err, deliveryId: job.deliveryId }, 'review job crashed');
    });
}

/**
 * Save a review job and put it on the review queue. Resolves once the job is stored, so a 202
 * answered after it means the job survives a crash or redeploy.
 * Resolves false when the queue no longer accepts jobs (it was closed for shutdown, while
 * requests on kept-alive connections are still being answered). Rejects when the job could not
 * be stored. In both cases the caller must not report the delivery as handled, or GitHub never
 * sends it again and the commit is never reviewed.
 * @param {ReviewJob} job
 * @returns {Promise<boolean>} whether the job was accepted
 */
export async function enqueueReview(job) {
  if (reviewQueue.closed) {
    logger.warn({ deliveryId: job.deliveryId }, 'review queue closed, job refused');
    return false;
  }
  await saveReviewJob(job);
  // Shutdown may have begun while the job was being saved. It is stored, so the next
  // start-up runs it; accepting it is still correct.
  if (!reviewQueue.closed) schedule(job);
  return true;
}

/**
 * Re-queue the jobs a previous process accepted but did not finish. Call once at start-up,
 * after the database is connected and before webhooks arrive.
 * @returns {Promise<number>} how many jobs were re-queued
 */
export async function resumeReviewJobs() {
  const stored = await listReviewJobs();
  for (const { job, attempts } of stored) {
    // attempts > 0: a worker had started it, so its claim is stuck "in_progress".
    if (attempts > 0) await releaseInterruptedClaim(job);
    schedule(job);
  }
  return stored.length;
}

/**
 * Wait for running review jobs on shutdown. Jobs still waiting stay stored and run after restart.
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
export function drainReviewQueue(timeoutMs) {
  return reviewQueue.close(timeoutMs);
}
