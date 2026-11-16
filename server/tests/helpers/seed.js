import { Review } from '../../src/store/reviewModel.js';

let counter = 0;

/** Comment helper. */
export const comment = (severity, category = 'bug', over = {}) => ({
  path: 'src/a.js',
  line: 2,
  severity,
  category,
  message: `${severity} ${category} issue`,
  ...over,
});

/**
 * Insert a review directly (bypassing the pipeline) with sensible defaults.
 * Each call gets a unique commit SHA so the unique index never collides.
 * @param {object} [over] any Review field; `createdAt` may be set to control ordering
 */
export async function seedReview(over = {}) {
  counter += 1;
  const doc = await Review.create({
    installationId: 987654,
    repoId: 1296269,
    repoPrivate: false,
    repoFullName: 'octocat/hello-world',
    owner: 'octocat',
    repo: 'hello-world',
    prNumber: counter,
    prTitle: `PR number ${counter}`,
    prUrl: `https://github.com/octocat/hello-world/pull/${counter}`,
    author: 'octocat',
    headSha: counter.toString(16).padStart(40, '0'),
    deliveryId: `secret-delivery-${counter}`,
    status: 'completed',
    providers: ['groq'],
    durationMs: 8000,
    filesReviewed: [{ path: 'src/a.js', provider: 'groq' }],
    filesSkipped: [{ path: 'package-lock.json', reason: 'lock_file' }],
    comments: [],
    totalFindings: 0,
    ...over,
  });
  return String(doc._id);
}

/** A Date `days` days before `from` at the given UTC hour. */
export function daysAgo(days, from = new Date(), hour = 12) {
  const d = new Date(from);
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour, 0, 0, 0);
  return d;
}
