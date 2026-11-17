import { logger } from '../config/logger.js';
import { inlineCode } from '../lib/markdown.js';
import { getInstallationOctokit } from './client.js';

/** Asks for the reaction that the feedback collector counts when the PR closes. */
export const FEEDBACK_LINE = '<sub>Was this helpful? React with 👍 or 👎.</sub>';

const SEVERITY_LABEL = { critical: '🔴 Critical', warning: '🟠 Warning', info: '🔵 Info' };

/**
 * Markdown for one finding, shown inline on the line it points at.
 * @param {import('../reviewer/index.js').ReviewComment} c
 * @returns {string}
 */
export function formatCommentBody(c) {
  const lines = [`**${SEVERITY_LABEL[c.severity]} · ${c.category}**`, '', c.message];
  if (c.suggestion) lines.push('', `**Suggestion:** ${c.suggestion}`);
  lines.push('', FEEDBACK_LINE);
  return lines.join('\n');
}

/** Fallback when GitHub rejects the inline comments: list the findings in the review body instead. */
function formatFindingsList(comments) {
  const items = comments.map(
    (c) =>
      `- ${inlineCode(`${c.path}:${c.line}`)} ${SEVERITY_LABEL[c.severity]} · ${c.category}: ${c.message}`,
  );
  return ['**Findings** (could not be attached to the diff lines):', ...items].join('\n');
}

/**
 * Post one PR review: inline comments on the RIGHT (new) side of the diff plus a summary body.
 * Always `event: COMMENT`, so the bot can never approve or block a PR.
 * The review is pinned to `headSha`, the commit that was actually reviewed, so a push that
 * lands mid-review cannot shift the lines the comments point at.
 * If GitHub rejects the inline comments (422: a line is not part of the diff), it retries as
 * a summary-only review with the findings listed in the body, so a review is never lost.
 * @param {{ installationId: number, owner: string, repo: string, prNumber: number,
 *           headSha: string, body: string, comments: import('../reviewer/index.js').ReviewComment[] }} params
 * @returns {Promise<{ reviewId: number, htmlUrl: string, inline: boolean }>} `inline` = comments were attached to lines
 */
export async function postReview({
  installationId,
  owner,
  repo,
  prNumber,
  headSha,
  body,
  comments,
}) {
  const octokit = await getInstallationOctokit(installationId);
  const send = (payload) =>
    octokit.request('POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews', {
      owner,
      repo,
      pull_number: prNumber,
      commit_id: headSha,
      event: 'COMMENT',
      ...payload,
    });

  try {
    const inlineComments = comments.map((c) => ({
      path: c.path,
      line: c.line,
      side: 'RIGHT',
      body: formatCommentBody(c),
    }));
    const { data } = await send({
      body,
      ...(inlineComments.length > 0 && { comments: inlineComments }),
    });
    return { reviewId: data.id, htmlUrl: data.html_url, inline: comments.length > 0 };
  } catch (err) {
    if (err.status !== 422 || comments.length === 0) throw err;
    logger.warn(
      { owner, repo, prNumber },
      'GitHub rejected inline comments (422); posting summary only',
    );
    const { data } = await send({ body: `${body}\n\n${formatFindingsList(comments)}` });
    return { reviewId: data.id, htmlUrl: data.html_url, inline: false };
  }
}
