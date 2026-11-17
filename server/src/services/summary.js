import { SEVERITIES } from '../config/constants.js';
import { inlineCode } from '../lib/markdown.js';

/** Posted once per PR per day when a daily review limit stops the review. */
export const LIMIT_NOTICE =
  '⏸️ **AutoReviewer:** the daily review limit was reached, so some or all files in this pull request were not reviewed. Reviews resume tomorrow (UTC); pushing a new commit then will trigger one.';

const SKIP_LABELS = {
  deleted: 'deleted file',
  lock_file: 'lock file',
  build_output: 'build output',
  minified: 'minified or generated',
  binary: 'binary or image',
  no_patch: 'diff too large for GitHub to show',
  too_large: 'diff over the size limit',
  file_limit: 'over the per-PR file limit',
};
const SEVERITY_ICON = { critical: '🔴', warning: '🟠', info: '🔵' };
const MAX_LISTED_SKIPS = 10;

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function findingsLine({ reviewed, comments, totalFindings }) {
  if (comments.length === 0)
    return `✅ No significant issues found in the ${plural(reviewed, 'file')} reviewed.`;
  const counts = SEVERITIES.map((s) => [s, comments.filter((c) => c.severity === s).length])
    .filter(([, n]) => n > 0)
    .map(([s, n]) => `${SEVERITY_ICON[s]} ${n} ${s}`)
    .join(' · ');
  const shown =
    totalFindings > comments.length
      ? ` (the ${comments.length} most severe of ${totalFindings})`
      : '';
  return `Reviewed ${plural(reviewed, 'file')} and found ${plural(comments.length, 'issue')}${shown}: ${counts}`;
}

function skippedSection(skipped) {
  if (skipped.length === 0) return null;
  const items = skipped
    .slice(0, MAX_LISTED_SKIPS)
    .map((s) => `- ${inlineCode(s.path)}: ${SKIP_LABELS[s.reason] ?? s.reason}`);
  if (skipped.length > MAX_LISTED_SKIPS)
    items.push(`- …and ${skipped.length - MAX_LISTED_SKIPS} more`);
  return `<details><summary>Skipped ${plural(skipped.length, 'file')}</summary>\n\n${items.join('\n')}\n\n</details>`;
}

/**
 * Build the Markdown body of the PR review. Pure function.
 * @param {{ reviewed: number, skipped: { path: string, reason: string }[], failed: number,
 *           comments: import('../reviewer/index.js').ReviewComment[], totalFindings: number,
 *           providers: string[], headSha: string, durationMs: number }} input
 * @returns {string}
 */
export function buildSummary(input) {
  const { failed, providers, headSha, durationMs } = input;
  const parts = ['### 🛡️ AutoReviewer', findingsLine(input)];
  if (failed > 0) {
    parts.push(
      `⚠️ ${plural(failed, 'file')} could not be reviewed (the AI providers failed or the review ran out of time), so ${failed === 1 ? 'it was' : 'they were'} not checked.`,
    );
  }
  parts.push(skippedSection(input.skipped));
  const via = providers.length > 0 ? ` with ${providers.join(' + ')}` : '';
  parts.push(
    `<sub>Commit \`${headSha.slice(0, 7)}\` reviewed in ${Math.max(1, Math.round(durationMs / 1000))}s${via}. AI-generated: verify before acting.</sub>`,
  );
  return parts.filter(Boolean).join('\n\n');
}

/**
 * Body for the rare case where nothing could be reviewed. Posted for any cause (LLM outage,
 * GitHub error, database down), so it does not name one.
 */
export const FAILURE_NOTICE =
  '### 🛡️ AutoReviewer\n\n⚠️ The automated review could not be completed because of a temporary problem with the bot. It will run again on the next push.';
