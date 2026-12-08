import { createQueue } from '../queue/index.js';
import { logger } from '../config/logger.js';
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

// One PR at a time, so a burst of webhooks cannot stampede the LLM free-tier limits.
const reviewQueue = createQueue({ name: 'review', concurrency: 1 });

/**
 * Put a review job on the review queue. Returns immediately.
 * Returns false when the queue no longer accepts jobs (it was closed for shutdown, while requests
 * on kept-alive connections are still being answered). The caller must then not report the
 * delivery as handled, or GitHub never sends it again and the commit is never reviewed.
 * @param {ReviewJob} job
 * @returns {boolean} whether the job was accepted
 */
export function enqueueReview(job) {
  if (reviewQueue.closed) {
    logger.warn({ deliveryId: job.deliveryId }, 'review queue closed, job refused');
    return false;
  }
  reviewQueue
    .add(() => reviewPullRequest(job))
    .catch((err) => {
      // reviewPullRequest is meant never to throw; this is the last safety net against unhandled rejections.
      logger.error({ err, deliveryId: job.deliveryId }, 'review job crashed');
    });
  return true;
}

/**
 * Wait for running review jobs on shutdown.
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
export function drainReviewQueue(timeoutMs) {
  return reviewQueue.close(timeoutMs);
}
