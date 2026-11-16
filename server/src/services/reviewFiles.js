import { reviewDiff } from '../reviewer/index.js';

/**
 * Review files one at a time (the LLM queue is sequential anyway) within a time budget.
 * Once the budget is spent the remaining files are reported as failed instead of reviewed.
 * This bounds how long one PR can hold the queue, and keeps a slow review well under the
 * 10 minutes after which the store treats an in-progress claim as abandoned.
 * @param {import('../github/files.js').FileDiff[]} files
 * @param {number} budgetMs
 * @param {(file: import('../github/files.js').FileDiff) => Promise<import('../reviewer/reviewDiff.js').FileReviewResult>} [review]
 *   injectable for tests
 * @returns {Promise<import('../reviewer/reviewDiff.js').FileReviewResult[]>} one result per file, in order
 */
export async function reviewFilesWithinBudget(files, budgetMs, review = reviewDiff) {
  const deadline = Date.now() + budgetMs;
  const results = [];
  for (const file of files) {
    if (Date.now() >= deadline) {
      results.push({
        path: file.path,
        comments: [],
        provider: null,
        error: 'time_budget_exceeded',
      });
    } else {
      results.push(await review(file));
    }
  }
  return results;
}
