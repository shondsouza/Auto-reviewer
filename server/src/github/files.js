import { z } from 'zod';
import { getInstallationOctokit } from './client.js';
import { parsePatch } from './patch.js';

/**
 * @typedef {Object} FileDiff
 * @property {string} path
 * @property {string} status added | modified | removed | renamed | copied | changed | unchanged
 * @property {number} additions
 * @property {number} deletions
 * @property {string|null} patch raw unified diff (null for binary or very large files)
 * @property {import('./patch.js').DiffLine[]} lines parsed patch
 * @property {number[]} addedLines new-file line numbers of every '+' line
 * @property {{ line: number, content: string }[]} [context] surrounding code of the head file
 */

const PER_PAGE = 100; // GitHub's maximum
const MAX_PAGES = 30; // GitHub caps a PR's file list at 3000 files = 30 pages

// Validate what we use from GitHub's response rather than trusting its shape.
const filesResponse = z.array(
  z.object({
    filename: z.string(),
    status: z.string(),
    additions: z.number().int(),
    deletions: z.number().int(),
    patch: z.string().optional(), // absent for binary files and diffs GitHub considers too large
  }),
);

/**
 * Fetch every changed file of a pull request, following pagination,
 * with each patch parsed into numbered lines.
 * @param {{ installationId: number, owner: string, repo: string, prNumber: number }} params
 * @returns {Promise<FileDiff[]>}
 * @throws {Error} on GitHub API errors (RequestError carries `.status`) or unexpected response shape
 */
export async function getPullRequestFiles({ installationId, owner, repo, prNumber }) {
  const octokit = await getInstallationOctokit(installationId);
  const files = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data } = await octokit.request('GET /repos/{owner}/{repo}/pulls/{pull_number}/files', {
      owner,
      repo,
      pull_number: prNumber,
      per_page: PER_PAGE,
      page,
    });
    files.push(...filesResponse.parse(data));
    if (data.length < PER_PAGE) break; // a short page is the last page
  }

  return files.map(toFileDiff);
}

function toFileDiff(file) {
  const patch = file.patch ?? null;
  return {
    path: file.filename,
    status: file.status,
    additions: file.additions,
    deletions: file.deletions,
    patch,
    ...parsePatch(patch),
  };
}
