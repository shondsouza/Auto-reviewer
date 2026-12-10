import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  getFileContent,
  getPullRequestFiles,
  getPullRequestHeadSha,
  postReview,
} from '../github/index.js';
import { buildContext, filterFiles, rankComments, reviewDiff } from '../reviewer/index.js';
import {
  claimLimitNotice,
  claimReview,
  completeReview,
  failReview,
  reserveUsage,
} from '../store/index.js';
import { isAccessRemoved } from './accessChanges.js';
import { reviewFilesWithinBudget } from './reviewFiles.js';
import { logFileFailures, logReviewFailed, safeError } from './failureLog.js';
import { FAILURE_NOTICE, LIMIT_NOTICE, buildSummary } from './summary.js';

const DAILY_LIMIT = 'daily_limit_reached';
// The PR moved on to a newer commit before this job started. Stored as a "failed" review (the
// final statuses are completed, partial and failed) but it is not a fault, so it is not logged as one.
const SUPERSEDED = 'superseded';

/**
 * @typedef {Object} ReviewOutcome
 * @property {'completed'|'partial'|'failed'|'skipped'} status "skipped" = this commit was already
 *   reviewed (or is being reviewed), so nothing was done and nothing is saved
 * @property {{ path: string, provider: string|null }[]} filesReviewed
 * @property {{ path: string, reason: string }[]} filesSkipped
 * @property {{ path: string, error: string }[]} filesFailed
 * @property {import('../reviewer/index.js').ReviewComment[]} comments the comments that were posted
 * @property {number} totalFindings valid findings before the per-PR cut
 * @property {string[]} providers LLM providers that served at least one file
 * @property {number} durationMs
 * @property {number|null} githubReviewId
 * @property {string|null} error short reason when status is "failed"; "superseded" = a newer
 *   commit was pushed before the review started, so nothing was posted (that commit has its own job)
 */

/** @returns {ReviewOutcome} an empty outcome; callers override what they know */
function outcomeOf(startedAt, overrides = {}) {
  return {
    status: 'completed',
    filesReviewed: [],
    filesSkipped: [],
    filesFailed: [],
    comments: [],
    totalFindings: 0,
    providers: [],
    durationMs: Date.now() - startedAt,
    githubReviewId: null,
    error: null,
    ...overrides,
  };
}

/** Post the failure notice; if even that fails there is nothing more to do but log it. */
async function tryPostFailureNotice(job) {
  try {
    await postReview({ ...job, body: FAILURE_NOTICE, comments: [] });
  } catch (err) {
    logger.error(
      { ...safeError(err), deliveryId: job.deliveryId },
      'could not post failure notice',
    );
  }
}

/** Rough token cost of reviewing one file: its diff and context, plus the fixed prompt. */
const estimateTokens = (file) => {
  const context = (file.context ?? []).reduce((n, l) => n + l.content.length + 8, 0);
  return Math.ceil((Math.min(file.patch?.length ?? 0, env.MAX_DIFF_CHARS) + context) / 3) + 700;
};

/**
 * The file with the code around its changes, so the model need not guess. Best effort: without
 * it the diff is reviewed alone. A new file is already whole in its diff.
 * Public repositories only: owners of private ones installed the App when only the diff was sent,
 * and sending more of their code needs their own opt-in. Unknown counts as private.
 */
async function withContext(job, file) {
  if (job.repoPrivate !== false) return file;
  if (env.MAX_CONTEXT_CHARS === 0 || file.status === 'added') return file;
  try {
    const text = await getFileContent({ ...job, path: file.path, ref: job.headSha });
    if (text === null) return file;
    return { ...file, context: buildContext(text, file, { maxChars: env.MAX_CONTEXT_CHARS }) };
  } catch (err) {
    logger.warn({ ...safeError(err), deliveryId: job.deliveryId }, 'could not fetch file context');
    return file;
  }
}

/**
 * Review one file if today's quota allows it. Quota is reserved before the LLM is called, and a
 * database problem counts as "no quota" so a broken counter can never mean unlimited use.
 */
async function reviewWithinQuota(job, changed) {
  const review = (file) => reviewDiff(file, { isPrivate: job.repoPrivate !== false });
  // A file that only deletes lines is never sent to the LLM (reviewDiff returns at once), so
  // it must not use up the installation's daily files or the token budget.
  if (changed.addedLines.length === 0) return review(changed);
  const file = await withContext(job, changed);
  const failed = (error) => ({ path: file.path, comments: [], provider: null, error });
  try {
    const reservation = await reserveUsage({
      installationId: job.installationId,
      estTokens: estimateTokens(file),
      caps: {
        installationFiles: env.DAILY_FILES_PER_INSTALLATION,
        globalTokens: env.DAILY_GROQ_TOKENS,
      },
    });
    if (!reservation.ok) {
      logger.info(
        { deliveryId: job.deliveryId, reason: reservation.reason },
        'daily limit reached',
      );
      return failed(DAILY_LIMIT);
    }
  } catch (err) {
    logger.error({ ...safeError(err), deliveryId: job.deliveryId }, 'could not check daily usage');
    return failed('usage_unavailable');
  }
  return review(file);
}

/** Post the daily-limit notice, at most once per PR per day. Best effort. */
async function tryPostLimitNotice(job) {
  try {
    if (!(await claimLimitNotice(job))) return;
    await postReview({ ...job, body: LIMIT_NOTICE, comments: [] });
  } catch (err) {
    logger.error({ ...safeError(err), deliveryId: job.deliveryId }, 'could not post limit notice');
  }
}

async function run(job, startedAt) {
  // The files endpoint has no ref: it always returns the diff at the PR's current head, while
  // the review is pinned to job.headSha. If the author pushed again while this job waited in the
  // queue, the line numbers would belong to the newer commit and the comments would land on the
  // wrong lines. The newer push queued its own job, so this one ends without posting anything.
  const currentHead = await getPullRequestHeadSha(job);
  if (currentHead.toLowerCase() !== job.headSha.toLowerCase()) {
    logger.info({ deliveryId: job.deliveryId }, 'a newer commit was pushed, nothing posted');
    return outcomeOf(startedAt, { status: 'failed', error: SUPERSEDED });
  }

  const files = await getPullRequestFiles(job);
  const { reviewable, skipped } = filterFiles(files);

  if (reviewable.length === 0) {
    // A PR that only touches lock files or images gets no comment: a bot reply would be noise.
    logger.info(
      { deliveryId: job.deliveryId, skipped: skipped.length },
      'nothing reviewable, nothing posted',
    );
    return outcomeOf(startedAt, { filesSkipped: skipped });
  }

  const results = await reviewFilesWithinBudget(reviewable, env.REVIEW_TIME_BUDGET_MS, (file) =>
    reviewWithinQuota(job, file),
  );
  const limited = results.some((r) => r.error === DAILY_LIMIT);
  const filesFailed = results.filter((r) => r.error).map((r) => ({ path: r.path, error: r.error }));
  const filesReviewed = results
    .filter((r) => !r.error)
    .map((r) => ({ path: r.path, provider: r.provider }));
  // From the reviewed files only: a provider that answered with unusable output for a file
  // (`invalid_output`) is named on that failed result but reviewed nothing.
  const providers = [...new Set(filesReviewed.map((f) => f.provider).filter(Boolean))];
  const base = { filesReviewed, filesSkipped: skipped, filesFailed, providers };

  if (filesReviewed.length === 0) {
    if (limited) await tryPostLimitNotice(job);
    else await tryPostFailureNotice(job);
    return outcomeOf(startedAt, {
      ...base,
      status: 'failed',
      error: limited ? DAILY_LIMIT : 'all_files_failed',
    });
  }

  const allFindings = results.flatMap((r) => r.comments);
  const comments = rankComments(allFindings, env.MAX_COMMENTS_PER_PR);
  const durationMs = Date.now() - startedAt;
  const posted = await postReview({
    ...job,
    body: buildSummary({
      reviewed: filesReviewed.length,
      skipped,
      failed: filesFailed,
      comments,
      totalFindings: allFindings.length,
      providers,
      headSha: job.headSha,
      durationMs,
    }),
    comments,
  });
  if (limited) await tryPostLimitNotice(job);
  return outcomeOf(startedAt, {
    ...base,
    status: filesFailed.length > 0 ? 'partial' : 'completed',
    comments,
    totalFindings: allFindings.length,
    githubReviewId: posted.reviewId,
  });
}

/** Run the pipeline; any failure becomes a "failed" outcome (and a notice on the PR). */
async function runSafely(job, startedAt, where) {
  try {
    return await run(job, startedAt);
  } catch (err) {
    logger.error({ ...where, ...safeError(err) }, 'review pipeline threw');
    await tryPostFailureNotice(job);
    return outcomeOf(startedAt, {
      status: 'failed',
      error: err.status ? `github_error_${err.status}` : 'unexpected_error',
    });
  }
}

/** Save the outcome. A save failure is logged, not thrown: the review itself is already on the PR. */
async function persist(reviewId, outcome, where) {
  try {
    await (outcome.status === 'failed'
      ? failReview(reviewId, outcome)
      : completeReview(reviewId, outcome));
  } catch (err) {
    logger.error({ ...where, ...safeError(err) }, 'could not save review outcome');
  }
}

/**
 * The whole pipeline for one PR: claim, check the PR still points at the commit, fetch files,
 * filter, review each, rank, post, save.
 * Never throws: any failure is logged and returned as a "failed" outcome, so one bad PR
 * cannot crash the worker or leave an unhandled rejection.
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

  // The App was uninstalled while this job waited in the queue: storing a review now would
  // bring back data that was just deleted.
  if (isAccessRemoved(job)) {
    logger.info(where, 'installation or repository was removed, skipping');
    return outcomeOf(startedAt, { status: 'skipped' });
  }

  let reviewId;
  try {
    reviewId = await claimReview(job, { retentionDays: env.REVIEW_RETENTION_DAYS });
  } catch (err) {
    // Without the DB we cannot guarantee "never review a commit twice", so do not review.
    logger.error({ ...where, ...safeError(err) }, 'could not claim review (database unavailable?)');
    logReviewFailed(job, 'database_unavailable');
    await tryPostFailureNotice(job);
    return outcomeOf(startedAt, { status: 'failed', error: 'database_unavailable' });
  }
  if (!reviewId) {
    logger.info(where, 'commit already reviewed or in progress, skipping');
    return outcomeOf(startedAt, { status: 'skipped' });
  }

  logger.info({ ...where, reviewId }, 'review started');
  const outcome = await runSafely(job, startedAt, where);
  if (outcome.status === 'failed' && outcome.error !== SUPERSEDED) {
    logReviewFailed(job, outcome.error);
  }
  logFileFailures(job, outcome.filesFailed);
  await persist(reviewId, outcome, where);
  logger.info(
    { ...where, status: outcome.status, comments: outcome.comments.length, ms: outcome.durationMs },
    'review finished',
  );
  return outcome;
}
