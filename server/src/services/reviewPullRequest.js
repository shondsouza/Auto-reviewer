import { logger } from '../config/logger.js';

/**
 * The whole pipeline for one PR. Phase 2 placeholder: the real pipeline
 * (fetch files, review, post, save) is built in Phases 3 to 6.
 * @param {import('./enqueueReview.js').ReviewJob} job
 * @returns {Promise<void>}
 */
export async function reviewPullRequest(job) {
  logger.info(
    {
      deliveryId: job.deliveryId,
      repo: `${job.owner}/${job.repo}`,
      pr: job.prNumber,
      sha: job.headSha,
    },
    'review job received (pipeline not implemented yet)',
  );
}
