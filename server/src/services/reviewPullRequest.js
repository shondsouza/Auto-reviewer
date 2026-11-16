import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { getPullRequestFiles, postReview } from '../github/index.js';
import { filterFiles, rankComments, reviewDiff } from '../reviewer/index.js';
import { FAILURE_NOTICE, buildSummary } from './summary.js';

/**
 * @typedef {Object} ReviewOutcome
 * @property {'completed'|'partial'|'failed'} status
 * @property {{ path: string, provider: string|null }[]} filesReviewed
 * @property {{ path: string, reason: string }[]} filesSkipped
 * @property {{ path: string, error: string }[]} filesFailed
 * @property {import('../reviewer/index.js').ReviewComment[]} comments the comments that were posted
 * @property {number} totalFindings valid findings before the per-PR cut
 * @property {string[]} providers LLM providers that served at least one file
 * @property {number} durationMs
 * @property {number|null} githubReviewId
 * @property {string|null} error short reason when status is "failed"
 */

/** Review files one at a time: the LLM queue is sequential anyway, and it keeps memory flat. */
async function reviewFiles(files) {
  const results = [];
  for (const file of files) results.push(await reviewDiff(file));
  return results;
}

/** Post the failure notice; if even that fails there is nothing more to do but log it. */
async function tryPostFailureNotice(job) {
  try {
    await postReview({ ...job, body: FAILURE_NOTICE, comments: [] });
  } catch (err) {
    logger.error({ err, deliveryId: job.deliveryId }, 'could not post failure notice');
  }
}

async function run(job, startedAt) {
  const files = await getPullRequestFiles(job);
  const { reviewable, skipped } = filterFiles(files);
  const outcome = {
    status: 'completed',
    filesReviewed: [],
    filesSkipped: skipped,
    filesFailed: [],
    comments: [],
    totalFindings: 0,
    providers: [],
    durationMs: 0,
    githubReviewId: null,
    error: null,
  };

  if (reviewable.length === 0) {
    // A PR that only touches lock files or images gets no comment: a bot reply would be noise.
    logger.info(
      { deliveryId: job.deliveryId, skipped: skipped.length },
      'nothing reviewable, nothing posted',
    );
    return { ...outcome, durationMs: Date.now() - startedAt };
  }

  const results = await reviewFiles(reviewable);
  outcome.filesFailed = results
    .filter((r) => r.error)
    .map((r) => ({ path: r.path, error: r.error }));
  outcome.filesReviewed = results
    .filter((r) => !r.error)
    .map((r) => ({ path: r.path, provider: r.provider }));
  outcome.providers = [...new Set(results.map((r) => r.provider).filter(Boolean))];

  if (outcome.filesReviewed.length === 0) {
    await tryPostFailureNotice(job);
    return {
      ...outcome,
      status: 'failed',
      error: 'all_files_failed',
      durationMs: Date.now() - startedAt,
    };
  }

  const allFindings = results.flatMap((r) => r.comments);
  outcome.totalFindings = allFindings.length;
  outcome.comments = rankComments(allFindings, env.MAX_COMMENTS_PER_PR);
  outcome.durationMs = Date.now() - startedAt;

  const posted = await postReview({
    ...job,
    body: buildSummary({
      reviewed: outcome.filesReviewed.length,
      skipped,
      failed: outcome.filesFailed.length,
      comments: outcome.comments,
      totalFindings: outcome.totalFindings,
      providers: outcome.providers,
      headSha: job.headSha,
      durationMs: outcome.durationMs,
    }),
    comments: outcome.comments,
  });
  outcome.githubReviewId = posted.reviewId;
  outcome.status = outcome.filesFailed.length > 0 ? 'partial' : 'completed';
  return outcome;
}

/**
 * The whole pipeline for one PR: fetch files, filter, review each, rank, post.
 * Never throws: any failure is logged and returned as a "failed" outcome, so one bad PR
 * cannot crash the worker or leave an unhandled rejection. (Phase 6 adds saving it.)
 * @param {import('./enqueueReview.js').ReviewJob} job
 * @returns {Promise<ReviewOutcome>}
 */
export async function reviewPullRequest(job) {
  const startedAt = Date.now();
  const where = {
    deliveryId: job.deliveryId,
    repo: `${job.owner}/${job.repo}`,
    pr: job.prNumber,
    sha: job.headSha,
  };
  logger.info(where, 'review started');
  try {
    const outcome = await run(job, startedAt);
    logger.info(
      {
        ...where,
        status: outcome.status,
        comments: outcome.comments.length,
        ms: outcome.durationMs,
      },
      'review finished',
    );
    return outcome;
  } catch (err) {
    logger.error({ ...where, err }, 'review failed');
    await tryPostFailureNotice(job);
    return {
      status: 'failed',
      filesReviewed: [],
      filesSkipped: [],
      filesFailed: [],
      comments: [],
      totalFindings: 0,
      providers: [],
      durationMs: Date.now() - startedAt,
      githubReviewId: null,
      error: err.status ? `github_error_${err.status}` : 'unexpected_error',
    };
  }
}
