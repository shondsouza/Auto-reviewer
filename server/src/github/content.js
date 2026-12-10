import { getInstallationOctokit } from './client.js';

// Bigger files are almost always generated or data, and are not worth the download.
const MAX_FILE_CHARS = 200_000;

/**
 * The text of one file at a commit, or null when it cannot serve as review context
 * (too big, not a plain file, or binary).
 * @param {{ installationId: number, owner: string, repo: string, path: string, ref: string }} params
 * @returns {Promise<string|null>}
 * @throws {Error} on GitHub API errors (RequestError carries `.status`)
 */
export async function getFileContent({ installationId, owner, repo, path, ref }) {
  const octokit = await getInstallationOctokit(installationId);
  const response = await octokit.request('GET /repos/{owner}/{repo}/contents/{path}', {
    owner,
    repo,
    path,
    ref,
    mediaType: { format: 'raw' },
  });
  // The raw media type answers with plain text, which the endpoint's type does not describe.
  const data = /** @type {unknown} */ (response.data);
  if (typeof data !== 'string' || data.length > MAX_FILE_CHARS || data.includes('\0')) return null;
  return data;
}
