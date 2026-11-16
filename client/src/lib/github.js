/**
 * Link to one line of a pull request's diff. GitHub anchors a file in the "Files changed" tab
 * as `#diff-<sha256 of the path>`, and a line on the new side of the diff as `R<line>`.
 * Falls back to the plain "Files changed" tab if SHA-256 is unavailable (e.g. an insecure page).
 * @param {string} prUrl e.g. https://github.com/octocat/hello/pull/3
 * @param {string} path file path inside the repository
 * @param {number} line line number on the new side of the diff
 * @returns {Promise<string>}
 */
export async function diffLineUrl(prUrl, path, line) {
  const filesUrl = `${prUrl.replace(/\/$/, '')}/files`;
  try {
    const bytes = new TextEncoder().encode(path);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${filesUrl}#diff-${hex}R${line}`;
  } catch {
    return filesUrl;
  }
}
