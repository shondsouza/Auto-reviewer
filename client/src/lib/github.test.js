import { afterEach, describe, expect, it, vi } from 'vitest';
import { diffLineUrl } from './github.js';

const PR = 'https://github.com/octocat/hello-world/pull/3';

describe('diffLineUrl', () => {
  afterEach(() => vi.unstubAllGlobals());

  it("anchors a line on the new side using GitHub's sha256-of-the-path scheme", async () => {
    // sha256("README.md"), the anchor GitHub itself uses for that file
    expect(await diffLineUrl(PR, 'README.md', 5)).toBe(
      `${PR}/files#diff-b335630551682c19a781afebcf4d07bf978fb1f8ac04c6bf87428ed5106870f5R5`,
    );
  });

  it('ignores a trailing slash on the PR url', async () => {
    expect(await diffLineUrl(`${PR}/`, 'README.md', 1)).toContain(`${PR}/files#diff-`);
  });

  it('falls back to the plain Files changed tab when SHA-256 is unavailable', async () => {
    vi.stubGlobal('crypto', {});
    expect(await diffLineUrl(PR, 'src/a.js', 9)).toBe(`${PR}/files`);
  });
});
