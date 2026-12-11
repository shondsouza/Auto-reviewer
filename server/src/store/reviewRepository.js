import mongoose from 'mongoose';
import { Review } from './reviewModel.js';

// A review stuck "in_progress" for this long belongs to a process that crashed or was
// redeployed (the queue is in-memory), so another delivery may take it over.
const STALE_CLAIM_MS = 10 * 60 * 1000;

const DAY_MS = 24 * 60 * 60 * 1000;
const DUPLICATE_KEY = 11000;

/** Fields copied from the webhook job; also reset when a failed review is claimed again. */
function jobFields(job) {
  return {
    installationId: job.installationId,
    repoId: job.repoId,
    repoPrivate: job.repoPrivate,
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
 * @typedef {Object} AccessScope who may read which reviews. A review is visible when its
 *   `repoId` is in `repoIds` (repositories the signed-in user can access on GitHub) or its
 *   `repoFullName` is in `repoNames` (public demo repositories). Both empty means nothing.
 * @property {number[]} repoIds
 * @property {string[]} repoNames
 */

/**
 * MongoDB filter for an access scope. Every dashboard read goes through this, and the scope
 * argument is required everywhere, so there is no way to read reviews "without a scope".
 * @param {AccessScope} scope
 */
export function scopeFilter(scope) {
  if (!scope || !Array.isArray(scope.repoIds) || !Array.isArray(scope.repoNames)) {
    throw new TypeError('an access scope is required');
  }
  const any = [];
  if (scope.repoIds.length > 0) any.push({ repoId: { $in: scope.repoIds } });
  if (scope.repoNames.length > 0) any.push({ repoFullName: { $in: scope.repoNames } });
  return any.length > 0 ? { $or: any } : { _id: { $in: [] } }; // empty $in matches nothing
}

/**
 * Atomically claim (repo, PR, head SHA) for review.
 * The unique index makes the insert the lock: of two concurrent callers exactly one wins.
 * @param {import('../services/enqueueReview.js').ReviewJob} job
 * @param {{ retentionDays?: number }} [options] the review is deleted that many days from now
 * @returns {Promise<string|null>} the review id, or null if this commit is already reviewed
 *   or being reviewed. A "failed" review, or an "in_progress" one older than 10 minutes
 *   (crashed process), can be claimed again.
 */
export async function claimReview(job, { retentionDays = 90 } = {}) {
  const expiresAt = new Date(Date.now() + retentionDays * DAY_MS);
  try {
    const doc = await Review.create({
      ...identity(job),
      ...jobFields(job),
      status: 'in_progress',
      expiresAt,
    });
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
        expiresAt,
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

/**
 * Repositories that have reviews but no stored repository id (reviews saved before login existed).
 * @returns {Promise<{ installationId: number, owner: string, repo: string }[]>}
 */
export async function listReposMissingRepoId() {
  const rows = await Review.aggregate([
    { $match: { repoId: { $exists: false } } },
    { $group: { _id: { installationId: '$installationId', owner: '$owner', repo: '$repo' } } },
  ]);
  return rows.map((r) => r._id);
}

/** Record the repository id on every review of one repository that lacks it. */
export async function setRepoIdForRepo({ installationId, owner, repo }, { repoId, repoPrivate }) {
  const { modifiedCount } = await Review.updateMany(
    { installationId, owner, repo, repoId: { $exists: false } },
    { $set: { repoId, repoPrivate } },
  );
  return modifiedCount;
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
 * @param {AccessScope} scope
 * @returns {Promise<object|null>} plain object, or null when the id is unknown, malformed, or
 *   outside the scope. Callers cannot tell those apart, so ids are never confirmed.
 */
export async function findReviewById(id, scope) {
  const access = scopeFilter(scope);
  if (!mongoose.isValidObjectId(id)) return null;
  return toPlain(await Review.findOne({ _id: id, ...access }).lean());
}

// Only what the list view needs: the heavy per-comment text stays in the database.
const LIST_PROJECTION = {
  repoId: 1,
  repoFullName: 1,
  prNumber: 1,
  prTitle: 1,
  prUrl: 1,
  author: 1,
  headSha: 1,
  status: 1,
  providers: 1,
  durationMs: 1,
  createdAt: 1,
  'comments.severity': 1,
  'filesReviewed.path': 1,
  'filesSkipped.path': 1,
};

/**
 * One page of reviews, newest first, for the dashboard list.
 * @param {{ page: number, limit: number, repo?: string, severity?: 'critical'|'warning'|'info',
 *   scope: AccessScope }} query `severity` keeps reviews that have at least one comment of that severity
 * @returns {Promise<{ items: object[], total: number }>} plain objects, never Mongoose documents
 */
export async function findReviews({ page, limit, repo, severity, scope }) {
  const filter = scopeFilter(scope);
  if (repo) filter.repoFullName = repo;
  if (severity) filter['comments.severity'] = severity;

  const [docs, total] = await Promise.all([
    // _id as a tie-breaker keeps pagination stable when two reviews share a timestamp.
    Review.find(filter, LIST_PROJECTION)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);
  return { items: docs.map(toPlain), total };
}

const countsOf = (rows) => Object.fromEntries(rows.map((r) => [r._id, r.n]));

/**
 * Aggregate numbers for the dashboard. Reviews still in progress are ignored.
 * @param {{ since: Date, scope: AccessScope }} params start of the per-day window, and who is asking
 * @returns {Promise<{ reviews: number, bySeverity: Record<string, number>, byCategory: Record<string, number>,
 *   perDay: { date: string, count: number }[], repos: string[], votes: { up: number, down: number } }>} days are UTC "YYYY-MM-DD"; days with no
 *   reviews are absent (the service fills them in)
 */
export async function getReviewStats({ since, scope }) {
  const [result] = await Review.aggregate([
    { $match: { status: { $ne: 'in_progress' }, ...scopeFilter(scope) } },
    {
      $facet: {
        reviews: [{ $count: 'n' }],
        bySeverity: [
          { $unwind: '$comments' },
          { $group: { _id: '$comments.severity', n: { $sum: 1 } } },
        ],
        byCategory: [
          { $unwind: '$comments' },
          { $group: { _id: '$comments.category', n: { $sum: 1 } } },
        ],
        perDay: [
          { $match: { createdAt: { $gte: since } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
              n: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ],
        repos: [{ $group: { _id: '$repoFullName' } }, { $sort: { _id: 1 } }],
        votes: [
          { $unwind: '$comments' },
          {
            $group: {
              _id: null,
              up: { $sum: '$comments.reactions.up' },
              down: { $sum: '$comments.reactions.down' },
            },
          },
        ],
      },
    },
  ]);
  return {
    reviews: result.reviews[0]?.n ?? 0,
    bySeverity: countsOf(result.bySeverity),
    byCategory: countsOf(result.byCategory),
    perDay: result.perDay.map((d) => ({ date: d._id, count: d.n })),
    repos: result.repos.map((r) => r._id),
    votes: { up: result.votes[0]?.up ?? 0, down: result.votes[0]?.down ?? 0 },
  };
}

/**
 * Reviews of one pull request that were posted to GitHub, for matching reactions to findings.
 * @returns {Promise<{ id: string, githubReviewId: number, comments: { path: string, line: number }[] }[]>}
 */
export async function findPostedReviewsForPr({ repoId, prNumber }) {
  const docs = await Review.find(
    /** @type {any} */ ({ repoId, prNumber, githubReviewId: { $type: 'number' } }),
    { githubReviewId: 1, 'comments.path': 1, 'comments.line': 1 },
  ).lean();
  return docs.map((/** @type {any} */ d) => ({
    id: String(d._id),
    githubReviewId: d.githubReviewId,
    comments: d.comments,
  }));
}

/**
 * Save reaction counts. `counts[i]` belongs to the i-th stored comment. Does nothing when the
 * review was deleted in the meantime (an update never creates a document).
 */
export async function saveReactions(id, counts) {
  const $set = { feedbackCheckedAt: new Date() };
  counts.forEach((c, i) => {
    if (c) $set[`comments.${i}.reactions`] = c;
  });
  await Review.updateOne({ _id: id }, { $set });
}

/**
 * Numbers for the admin view. Aggregates only: no repository, path or comment text.
 * @param {{ since: Date }} params start of the per-day window
 */
export async function getAdminReviewStats({ since }) {
  const [result] = await Review.aggregate([
    { $match: { status: { $ne: 'in_progress' } } },
    {
      $facet: {
        perDay: [
          { $match: { createdAt: { $gte: since } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: 'UTC' } },
              // A review is per commit (repo, PR, head SHA), so one PR pushed five times in a
              // day is five reviews. Collect the distinct PRs and count those instead.
              prKeys: { $addToSet: { repo: '$repoFullName', pr: '$prNumber' } },
              files: { $sum: { $size: { $ifNull: ['$filesReviewed', []] } } },
            },
          },
          { $project: { prs: { $size: '$prKeys' }, files: 1 } },
          { $sort: { _id: 1 } },
        ],
        activeInstallations: [
          { $match: { createdAt: { $gte: since } } },
          { $group: { _id: '$installationId' } },
          { $count: 'n' },
        ],
        votes: [
          { $unwind: '$comments' },
          {
            $group: {
              _id: null,
              up: { $sum: '$comments.reactions.up' },
              down: { $sum: '$comments.reactions.down' },
            },
          },
        ],
      },
    },
  ]);
  return {
    perDay: result.perDay.map((d) => ({ date: d._id, prs: d.prs, files: d.files })),
    activeInstallations: result.activeInstallations[0]?.n ?? 0,
    votes: { up: result.votes[0]?.up ?? 0, down: result.votes[0]?.down ?? 0 },
  };
}

/**
 * Give reviews that have no expiry date one (their creation date plus the retention period).
 * Runs at start-up for reviews saved before retention existed. Never moves an existing date.
 * @param {number} retentionDays
 * @returns {Promise<number>} how many reviews were updated
 */
export async function backfillExpiry(retentionDays) {
  const { modifiedCount } = await Review.updateMany(
    { expiresAt: { $exists: false } },
    [
      {
        $set: {
          expiresAt: { $dateAdd: { startDate: '$createdAt', unit: 'day', amount: retentionDays } },
        },
      },
    ],
    { updatePipeline: true },
  );

  return modifiedCount;
}

/**
 * Mark reviews left "in_progress" by an earlier process as failed with error "interrupted".
 * Runs at start-up: a shutdown drains the queue for less time than a review may take, and the
 * webhook was already answered, so nothing redelivers it and the stale-claim takeover in
 * claimReview only happens if the same commit arrives again. Without this the dashboard shows
 * the review running until retention deletes it. Only claims older than STALE_CLAIM_MS are
 * touched, the same line claimReview uses, so a review another live instance is running
 * (claimed moments ago) is left alone.
 * @param {Date} [now]
 * @returns {Promise<number>} how many reviews were marked
 */
export async function failInterruptedReviews(now = new Date()) {
  const { modifiedCount } = await Review.updateMany(
    { status: 'in_progress', updatedAt: { $lt: new Date(now.getTime() - STALE_CLAIM_MS) } },
    { $set: { status: 'failed', error: 'interrupted' } },
  );
  return modifiedCount;
}

/**
 * Delete every review of one installation (the App was uninstalled).
 * @returns {Promise<number>} how many were deleted
 */
export async function deleteReviewsByInstallation(installationId) {
  const { deletedCount } = await Review.deleteMany({ installationId });
  return deletedCount;
}

/**
 * Delete the reviews of repositories that were removed from an installation.
 * @param {number} installationId
 * @param {number[]} repoIds
 * @returns {Promise<number>} how many were deleted
 */
export async function deleteReviewsByRepoIds(installationId, repoIds) {
  if (repoIds.length === 0) return 0;
  const { deletedCount } = await Review.deleteMany({ installationId, repoId: { $in: repoIds } });
  return deletedCount;
}
