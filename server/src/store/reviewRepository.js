import mongoose from 'mongoose';
import { Review } from './reviewModel.js';

// A review stuck "in_progress" for this long belongs to a process that crashed or was
// redeployed (the queue is in-memory), so another delivery may take it over.
const STALE_CLAIM_MS = 10 * 60 * 1000;

const DUPLICATE_KEY = 11000;

/** Fields copied from the webhook job; also reset when a failed review is claimed again. */
function jobFields(job) {
  return {
    installationId: job.installationId,
    owner: job.owner,
    repo: job.repo,
    prTitle: job.prTitle,
    prUrl: job.prUrl,
    author: job.author,
    deliveryId: job.deliveryId,
  };
}

const identity = (job) => ({
  repoFullName: `${job.owner}/${job.repo}`,
  prNumber: job.prNumber,
  headSha: job.headSha.toLowerCase(),
});

/** Plain-object view of a stored review: string id, no Mongoose internals. */
function toPlain(doc) {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return { id: String(_id), ...rest };
}

/**
 * Atomically claim (repo, PR, head SHA) for review.
 * The unique index makes the insert the lock: of two concurrent callers exactly one wins.
 * @param {import('../services/enqueueReview.js').ReviewJob} job
 * @returns {Promise<string|null>} the review id, or null if this commit is already reviewed
 *   or being reviewed. A "failed" review, or an "in_progress" one older than 10 minutes
 *   (crashed process), can be claimed again.
 */
export async function claimReview(job) {
  try {
    const doc = await Review.create({ ...identity(job), ...jobFields(job), status: 'in_progress' });
    return String(doc._id);
  } catch (err) {
    if (err.code !== DUPLICATE_KEY) throw err;
  }

  const staleBefore = new Date(Date.now() - STALE_CLAIM_MS);
  const reclaimed = await Review.findOneAndUpdate(
    {
      ...identity(job),
      $or: [{ status: 'failed' }, { status: 'in_progress', updatedAt: { $lt: staleBefore } }],
    },
    {
      $set: {
        ...jobFields(job),
        status: 'in_progress',
        providers: [],
        durationMs: 0,
        filesReviewed: [],
        filesSkipped: [],
        filesFailed: [],
        comments: [],
        totalFindings: 0,
        githubReviewId: null,
        error: null,
      },
    },
    { returnDocument: 'after', runValidators: true, projection: { _id: 1 } },
  ).lean();
  return reclaimed ? String(reclaimed._id) : null;
}

function outcomeFields(outcome) {
  return {
    providers: outcome.providers,
    durationMs: outcome.durationMs,
    filesReviewed: outcome.filesReviewed,
    filesSkipped: outcome.filesSkipped,
    filesFailed: outcome.filesFailed,
    comments: outcome.comments,
    totalFindings: outcome.totalFindings,
    githubReviewId: outcome.githubReviewId,
    error: outcome.error,
  };
}

async function save(id, status, outcome) {
  await Review.updateOne(
    { _id: id },
    { $set: { status, ...outcomeFields(outcome) } },
    { runValidators: true },
  );
}

/**
 * Save a finished review.
 * @param {string} id from claimReview
 * @param {import('../services/reviewPullRequest.js').ReviewOutcome} outcome status "completed" or "partial"
 * @returns {Promise<void>}
 */
export function completeReview(id, outcome) {
  return save(id, outcome.status, outcome);
}

/**
 * Record that a review failed, keeping whatever was learned (skipped and failed files).
 * @param {string} id from claimReview
 * @param {import('../services/reviewPullRequest.js').ReviewOutcome} outcome
 * @returns {Promise<void>}
 */
export function failReview(id, outcome) {
  return save(id, 'failed', outcome);
}

/**
 * @param {string} id
 * @returns {Promise<object|null>} plain object, or null when the id is unknown or malformed
 */
export async function findReviewById(id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return toPlain(await Review.findById(id).lean());
}
