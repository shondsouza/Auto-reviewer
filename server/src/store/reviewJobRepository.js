import { ReviewJob } from './reviewJobModel.js';
import { Review } from './reviewModel.js';

const JOB_TTL_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Save an accepted review job. Idempotent: the same delivery saved twice (a redelivery) keeps
 * one document and its attempt count. Throws if the database is unavailable.
 * @param {import('../services/enqueueReview.js').ReviewJob} job
 */
export async function saveReviewJob(job) {
  await ReviewJob.updateOne(
    { _id: job.deliveryId },
    {
      $setOnInsert: {
        installationId: job.installationId,
        repoId: job.repoId,
        job,
        attempts: 0,
        expiresAt: new Date(Date.now() + JOB_TTL_MS),
      },
    },
    { upsert: true },
  );
}

/**
 * Record that a worker is starting the job.
 * @param {string} deliveryId
 * @returns {Promise<number|null>} the attempt number (1 for the first start), or null when the
 *   job is no longer stored (it was deleted because its repository was removed)
 */
export async function startReviewJob(deliveryId) {
  const doc = await ReviewJob.findOneAndUpdate(
    { _id: deliveryId },
    { $inc: { attempts: 1 } },
    { returnDocument: 'after', projection: { attempts: 1 } },
  ).lean();
  return doc ? doc.attempts : null;
}

/** Forget a job that has finished (whatever its outcome). */
export async function deleteReviewJob(deliveryId) {
  await ReviewJob.deleteOne({ _id: deliveryId });
}

/**
 * Every stored job, oldest first: what a previous process accepted but did not finish.
 * @returns {Promise<{ job: import('../services/enqueueReview.js').ReviewJob, attempts: number }[]>}
 */
export async function listReviewJobs() {
  const docs = await ReviewJob.find({}, { job: 1, attempts: 1 }).sort({ createdAt: 1 }).lean();
  return docs.map((d) => ({ job: d.job, attempts: d.attempts }));
}

/**
 * The process that was running this job died, so its review claim is still "in_progress" and
 * would block the retry for 10 minutes. Mark it failed so the retry can claim it at once.
 * Only an in-progress claim is touched: a finished review stays finished.
 * @param {import('../services/enqueueReview.js').ReviewJob} job
 */
export async function releaseInterruptedClaim(job) {
  await Review.updateOne(
    {
      repoFullName: `${job.owner}/${job.repo}`,
      prNumber: job.prNumber,
      headSha: job.headSha.toLowerCase(),
      status: 'in_progress',
    },
    { $set: { status: 'failed', error: 'interrupted' } },
  );
}

/** The App was uninstalled: drop its pending jobs. @returns {Promise<number>} */
export async function deleteReviewJobsByInstallation(installationId) {
  const { deletedCount } = await ReviewJob.deleteMany({ installationId });
  return deletedCount;
}

/** Repositories were removed from an installation: drop their pending jobs. @returns {Promise<number>} */
export async function deleteReviewJobsByRepoIds(installationId, repoIds) {
  if (repoIds.length === 0) return 0;
  const { deletedCount } = await ReviewJob.deleteMany({ installationId, repoId: { $in: repoIds } });
  return deletedCount;
}
