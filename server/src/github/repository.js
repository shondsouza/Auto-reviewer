import { getInstallationOctokit } from './client.js';

/**
 * Look up a repository through an installation.
 * @param {{ installationId: number, owner: string, repo: string }} params
 * @returns {Promise<{ id: number, private: boolean }>}
 * @throws {Error} on GitHub API errors (RequestError carries `.status`), e.g. 404 when the
 *   repository was deleted or the installation no longer covers it
 */
export async function getRepository({ installationId, owner, repo }) {
  const octokit = await getInstallationOctokit(installationId);
  const { data } = await octokit.request('GET /repos/{owner}/{repo}', { owner, repo });
  return { id: Number(data.id), private: Boolean(data.private) };
}
