import { getInstallationOctokit } from './client.js';

const MAX_PAGES = 10; // 1,000 review comments is far more than a PR of this bot's size has

/**
 * Reaction counts on the review comments of a pull request, grouped by the review they belong to.
 * One list call per page, and GitHub includes a reaction summary on every comment, so there is
 * no request per comment. Only counts are read, never who reacted.
 * @param {{ installationId: number, owner: string, repo: string, prNumber: number }} params
 * @returns {Promise<{ reviewId: number, path: string, line: number|null, up: number, down: number }[]>}
 *   `line` is the line in the commit the comment was posted on
 */
export async function getReviewCommentReactions({ installationId, owner, repo, prNumber }) {
  const octokit = await getInstallationOctokit(installationId);
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data } = await octokit.request(
      'GET /repos/{owner}/{repo}/pulls/{pull_number}/comments',
      {
        owner,
        repo,
        pull_number: prNumber,
        per_page: 100,
        page,
      },
    );
    for (const c of data) {
      out.push({
        reviewId: Number(c.pull_request_review_id),
        path: c.path,
        // The bot's comments are posted on (and stored with) lines of the reviewed commit, which
        // is the comment's original commit. `line` is moved by later pushes (and is null once
        // the line is gone), so it is only a fallback.
        line: c.original_line ?? c.line ?? null,
        up: Number(c.reactions?.['+1'] ?? 0),
        down: Number(c.reactions?.['-1'] ?? 0),
      });
    }
    if (data.length < 100) break;
  }
  return out;
}
