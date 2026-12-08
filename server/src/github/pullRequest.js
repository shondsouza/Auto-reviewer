import { z } from 'zod';
import { getInstallationOctokit } from './client.js';

// Validate the one field we use rather than trusting the response's shape.
const pullResponse = z.object({ head: z.object({ sha: z.string().min(1) }) });

/**
 * The commit a pull request points at right now. `GET /pulls/{n}/files` has no ref parameter
 * and always lists the diff at this commit, so a review must check it before reading the files.
 * @param {{ installationId: number, owner: string, repo: string, prNumber: number }} params
 * @returns {Promise<string>} the head commit SHA
 * @throws {Error} on GitHub API errors (RequestError carries `.status`) or unexpected response shape
 */
export async function getPullRequestHeadSha({ installationId, owner, repo, prNumber }) {
  const octokit = await getInstallationOctokit(installationId);
  const { data } = await octokit.request('GET /repos/{owner}/{repo}/pulls/{pull_number}', {
    owner,
    repo,
    pull_number: prNumber,
  });
  return pullResponse.parse(data).head.sha;
}
