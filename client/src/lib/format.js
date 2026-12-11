export const SEVERITIES = ['critical', 'warning', 'info'];

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const shortDay = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Nov 16, 2026, 3:04 PM" in the viewer's time zone. */
export const formatDateTime = (iso) => dateTime.format(new Date(iso));

/** "Nov 16" for a "YYYY-MM-DD" UTC day (the API buckets by UTC day). */
export const formatDay = (day) => shortDay.format(new Date(`${day}T00:00:00Z`));

/** 8450 -> "8.5 s"; 540 -> "0.5 s"; 0 -> "-" */
// Round in tenths first: 8.45.toFixed(1) is "8.4" because 8.45 is not exact in binary.
export const formatDuration = (ms) =>
  ms > 0 ? `${(Math.round(ms / 100) / 10).toFixed(1)} s` : '-';

export const shortSha = (sha) => sha.slice(0, 7);

/** Why a file was skipped, in plain words (mirrors the summary the bot posts). */
export const SKIP_LABELS = {
  deleted: 'Deleted file',
  lock_file: 'Lock file',
  build_output: 'Build output',
  minified: 'Minified or generated',
  binary: 'Binary or image',
  renamed: 'Renamed, no content changes',
  no_patch: 'Diff too large for GitHub to show',
  too_large: 'Diff over the size limit',
  file_limit: 'Over the per-PR file limit',
};

/**
 * Human wording for why one file could not be reviewed (mirrors the summary the bot posts).
 * Provider failures are stored as "code: details", so only the part before the colon counts.
 */
export function describeFileFailure(error) {
  const code = String(error ?? '').split(':')[0];
  if (code === 'time_budget_exceeded') return 'the review ran out of time';
  if (code === 'invalid_output') return 'the AI returned an unusable answer';
  if (code === 'daily_limit_reached') return 'the daily review limit was reached';
  if (code === 'usage_unavailable') return 'the daily usage check was unavailable';
  if (code === 'private_repo_provider_failed')
    return 'the AI providers approved for private code failed';
  return 'the AI providers failed';
}

/** Human wording for a failure code saved on a review. */
export function describeFailure(error) {
  if (!error) return 'The review did not complete.';
  // Every file failed, not necessarily for the same reason (the usage check can be down too),
  // so point at the per-file reasons rather than guess one.
  if (error === 'all_files_failed')
    return 'No file could be reviewed. The reason for each file is listed under "Could not be reviewed".';
  if (error === 'daily_limit_reached')
    return 'The daily review limit was reached before any file could be reviewed. It resets at midnight UTC.';
  if (error === 'database_unavailable')
    return 'The database was unavailable, so the review was not started.';
  if (error === 'superseded')
    return 'A newer commit was pushed to the pull request while this review was waiting, so this one was skipped and the newer commit gets its own review.';
  if (error === 'interrupted')
    return 'The server restarted while this review was running, so it did not finish. Push a new commit to review the pull request again.';
  if (error.startsWith('github_error_'))
    return `GitHub returned an error (HTTP ${error.slice(13)}).`;
  return 'An unexpected error stopped the review.';
}

/** Only link out to GitHub: the URL comes from stored data, so do not trust it blindly. */
export const isGithubUrl = (url) =>
  typeof url === 'string' && url.startsWith('https://github.com/');

/** 95000 -> "1m 35s", 3700000 -> "1h 1m", under a second -> "0s". */
export function formatTimeSpent(ms) {
  const s = Math.floor((ms ?? 0) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  return `${Math.floor(m / 60)}h ${m % 60}m`;
}

/** "just now", "45s ago", "3m ago", "2h ago", "3d ago". */
export function formatAgo(at, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - new Date(at).getTime()) / 1000));
  if (s < 5) return 'just now';
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}
