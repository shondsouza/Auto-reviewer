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
 * @param {ReviewJob} job
 * @returns {void}
 */
export function enqueueReview(job) {
  reviewQueue
    .add(() => reviewPullRequest(job))
    .catch((err) => {
      // reviewPullRequest is meant never to throw; this is the last safety net against unhandled rejections.
      logger.error({ err, deliveryId: job.deliveryId }, 'review job crashed');
    });
}

/**
 * Wait for running review jobs on shutdown.
 * @param {number} timeoutMs
 * @returns {Promise<void>}
 */
export function drainReviewQueue(timeoutMs) {
  return reviewQueue.close(timeoutMs);
}
