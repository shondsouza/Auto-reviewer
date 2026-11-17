import { logger } from '../config/logger.js';
import { getReviewCommentReactions } from '../github/index.js';
import { findPostedReviewsForPr, saveReactions } from '../store/index.js';
import { isAccessRemoved } from './accessChanges.js';

/**
 * When a PR closes, read the 👍/👎 on the bot's comments and store the counts on the review.
 * Reactions added after the PR closes are not counted. Never throws; best effort.
 * @param {{ installationId: number, repoId: number, owner: string, repo: string, prNumber: number }} pr
 * @returns {Promise<number>} how many reviews were updated
 */
export async function collectFeedback(pr) {
  try {
    if (isAccessRemoved(pr)) return 0;
    const reviews = await findPostedReviewsForPr(pr);
    if (reviews.length === 0) return 0;
    const reactions = await getReviewCommentReactions(pr);
    for (const review of reviews) {
      const mine = reactions.filter((r) => r.reviewId === review.githubReviewId);
      // Two findings can share a path and line, so each GitHub comment is used at most once
      // (both lists are in posting order); otherwise the second would copy the first's votes.
      const counts = review.comments.map((c) => {
        const at = mine.findIndex((r) => r.path === c.path && r.line === c.line);
        if (at === -1) return null;
        const [match] = mine.splice(at, 1);
        return { up: match.up, down: match.down };
      });
      await saveReactions(review.id, counts);
    }
    return reviews.length;
  } catch (err) {
    logger.warn(
      { err, repo: `${pr.owner}/${pr.repo}`, pr: pr.prNumber },
      'could not collect feedback',
    );
    return 0;
  }
}
