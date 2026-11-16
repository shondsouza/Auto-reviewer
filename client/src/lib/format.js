export const SEVERITIES = ['critical', 'warning', 'info'];

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const shortDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Nov 16, 2026, 3:04 PM" in the viewer's time zone. */
export const formatDateTime = (iso) => dateTime.format(new Date(iso));

/** "Nov 16" for a "YYYY-MM-DD" UTC day (the API buckets by UTC day). */
export const formatDay = (day) => shortDay.format(new Date(`${day}T00:00:00Z`));

/** 8450 -> "8.5 s"; 540 -> "0.5 s"; 0 -> "-" */
export const formatDuration = (ms) => (ms > 0 ? `${(ms / 1000).toFixed(1)} s` : '-');

export const shortSha = (sha) => sha.slice(0, 7);

/** Why a file was skipped, in plain words (mirrors the summary the bot posts). */
export const SKIP_LABELS = {
  deleted: 'Deleted file',
  lock_file: 'Lock file',
  build_output: 'Build output',
  minified: 'Minified or generated',
  binary: 'Binary or image',
  no_patch: 'Diff too large for GitHub to show',
  too_large: 'Diff over the size limit',
  file_limit: 'Over the per-PR file limit',
};

/** Human wording for why one file could not be reviewed. */
export function describeFileFailure(error) {
  if (error === 'time_budget_exceeded') return 'the review ran out of time';
  if (error === 'invalid_output') return 'the AI returned an unusable answer';
  return 'the AI providers failed';
}

/** Human wording for a failure code saved on a review. */
export function describeFailure(error) {
  if (!error) return 'The review did not complete.';
  if (error === 'all_files_failed')
    return 'No file could be reviewed (the AI providers failed or the review ran out of time).';
  if (error === 'database_unavailable')
    return 'The database was unavailable, so the review was not started.';
  if (error.startsWith('github_error_'))
    return `GitHub returned an error (HTTP ${error.slice(13)}).`;
  return 'An unexpected error stopped the review.';
}

/** Only link out to GitHub: the URL comes from stored data, so do not trust it blindly. */
export const isGithubUrl = (url) =>
  typeof url === 'string' && url.startsWith('https://github.com/');
