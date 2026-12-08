import { env } from '../config/env.js';

/**
 * Rules for skipping files, checked in order; the first match gives the skip reason.
 * Plain data on purpose: adding a rule is one line. `maxDiffChars` is passed to each test.
 * @type {{ reason: string, test: (file: import('../github/files.js').FileDiff, maxDiffChars: number) => boolean }[]}
 */
export const SKIP_RULES = [
  { reason: 'deleted', test: (f) => f.status === 'removed' },
  {
    reason: 'lock_file',
    test: (f) =>
      /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|bun\.lockb?|Cargo\.lock|composer\.lock|Gemfile\.lock|poetry\.lock|Pipfile\.lock|go\.sum)$/.test(
        f.path,
      ) || f.path.endsWith('.lock'),
  },
  {
    reason: 'build_output',
    test: (f) => /(^|\/)(dist|build|node_modules|coverage|\.next)\//.test(f.path),
  },
  { reason: 'minified', test: (f) => /\.min\.(js|css)$|\.map$/.test(f.path) },
  {
    reason: 'binary',
    test: (f) =>
      /\.(png|jpe?g|gif|webp|ico|bmp|svg|pdf|zip|gz|tgz|tar|7z|woff2?|ttf|otf|eot|mp[34]|mov|wasm|exe|dll|so|bin)$/i.test(
        f.path,
      ),
  },
  // GitHub also omits the patch when the content did not change, as in a pure `git mv`: that
  // is not a diff too large to show, so it gets its own reason. (files.js maps a missing patch
  // to null.)
  {
    reason: 'renamed',
    test: (f) => f.status === 'renamed' && f.patch === null && f.additions + f.deletions === 0,
  },
  // GitHub omits the patch for binary files and for diffs it considers too large.
  { reason: 'no_patch', test: (f) => f.patch === null },
  { reason: 'too_large', test: (f, maxDiffChars) => f.patch.length > maxDiffChars },
];

/**
 * Split files into those worth reviewing and those to skip, with a reason for each skip.
 * Files beyond `maxFiles` are skipped with reason `file_limit` (GitHub order is kept,
 * so which files make the cut is predictable).
 * @param {import('../github/files.js').FileDiff[]} files
 * @param {{ maxDiffChars?: number, maxFiles?: number }} [options] default to env values
 * @returns {{ reviewable: import('../github/files.js').FileDiff[], skipped: { path: string, reason: string }[] }}
 */
export function filterFiles(
  files,
  { maxDiffChars = env.MAX_DIFF_CHARS, maxFiles = env.MAX_FILES_PER_PR } = {},
) {
  const reviewable = [];
  const skipped = [];

  for (const file of files) {
    const rule = SKIP_RULES.find((r) => r.test(file, maxDiffChars));
    if (rule) skipped.push({ path: file.path, reason: rule.reason });
    else if (reviewable.length >= maxFiles) skipped.push({ path: file.path, reason: 'file_limit' });
    else reviewable.push(file);
  }
  return { reviewable, skipped };
}
