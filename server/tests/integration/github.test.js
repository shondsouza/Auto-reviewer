import nock from 'nock';
import { describe, expect, it } from 'vitest';
import { getPullRequestFiles, getPullRequestHeadSha } from '../../src/github/index.js';
import { API, mockInstallationToken, prFile } from '../helpers/github.js';

const params = { installationId: 111, owner: 'octocat', repo: 'hello-world', prNumber: 42 };
const filesPath = '/repos/octocat/hello-world/pulls/42/files';

describe('getPullRequestFiles', () => {
  it('authenticates as the installation and returns parsed files', async () => {
    const token = mockInstallationToken(111);
    const files = nock(API, { reqheaders: { authorization: 'token ghs_faketoken' } })
      .get(filesPath)
      .query({ per_page: 100, page: 1 })
      .reply(200, [
        prFile('src/a.js', { patch: '@@ -1,2 +1,3 @@\n a\n+b\n c', additions: 1 }),
        prFile('logo.png', { patch: undefined, status: 'added' }),
      ]);

    const result = await getPullRequestFiles(params);

    expect(token.isDone()).toBe(true);
    expect(files.isDone()).toBe(true);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      path: 'src/a.js',
      status: 'modified',
      additions: 1,
      addedLines: [2],
    });
    expect(result[0].lines).toHaveLength(3);
    expect(result[1]).toMatchObject({ path: 'logo.png', patch: null, lines: [], addedLines: [] });
  });

  it('follows pagination until a short page', async () => {
    mockInstallationToken(111);
    const page1 = Array.from({ length: 100 }, (_, i) => prFile(`src/f${i}.js`));
    const page2 = [prFile('src/last.js')];
    const p1 = nock(API).get(filesPath).query({ per_page: 100, page: 1 }).reply(200, page1);
    const p2 = nock(API).get(filesPath).query({ per_page: 100, page: 2 }).reply(200, page2);

    const result = await getPullRequestFiles(params);

    expect(result).toHaveLength(101);
    expect(result.at(-1).path).toBe('src/last.js');
    expect(p1.isDone() && p2.isDone()).toBe(true);
  });

  it('requests another page when exactly 100 files came back, and stops on an empty one', async () => {
    mockInstallationToken(111);
    nock(API)
      .get(filesPath)
      .query({ per_page: 100, page: 1 })
      .reply(
        200,
        Array.from({ length: 100 }, (_, i) => prFile(`f${i}.js`)),
      );
    const p2 = nock(API).get(filesPath).query({ per_page: 100, page: 2 }).reply(200, []);
    expect(await getPullRequestFiles(params)).toHaveLength(100);
    expect(p2.isDone()).toBe(true);
  });

  it('propagates GitHub API errors with their status', async () => {
    mockInstallationToken(111);
    nock(API).get(filesPath).query(true).reply(404, { message: 'Not Found' });
    await expect(getPullRequestFiles(params)).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a response that does not have the expected shape', async () => {
    mockInstallationToken(111);
    nock(API)
      .get(filesPath)
      .query(true)
      .reply(200, [{ filename: 'x.js' }]);
    await expect(getPullRequestFiles(params)).rejects.toThrow();
  });

  it('fails when the installation token cannot be obtained', async () => {
    nock(API)
      .post('/app/installations/222/access_tokens')
      .reply(401, { message: 'Bad credentials' });
    await expect(getPullRequestFiles({ ...params, installationId: 222 })).rejects.toMatchObject({
      status: 401,
    });
  });
});

describe('getPullRequestHeadSha', () => {
  const prPath = '/repos/octocat/hello-world/pulls/42';

  it("returns the PR's current head commit, read as the installation", async () => {
    mockInstallationToken(111);
    nock(API, { reqheaders: { authorization: 'token ghs_faketoken' } })
      .get(prPath)
      .reply(200, { number: 42, head: { sha: 'abc123', ref: 'feature' } });
    expect(await getPullRequestHeadSha(params)).toBe('abc123');
  });

  it('passes GitHub errors through with their status', async () => {
    mockInstallationToken(111);
    nock(API).get(prPath).reply(404, { message: 'Not Found' });
    await expect(getPullRequestHeadSha(params)).rejects.toMatchObject({ status: 404 });
  });

  it('rejects a response without a head SHA', async () => {
    mockInstallationToken(111);
    nock(API).get(prPath).reply(200, { number: 42 });
    await expect(getPullRequestHeadSha(params)).rejects.toThrow();
  });
});
