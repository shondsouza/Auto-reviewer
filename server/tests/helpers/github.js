import nock from 'nock';

export const API = 'https://api.github.com';

/** Mock the installation-token exchange that @octokit/app performs before any API call. */
export function mockInstallationToken(installationId) {
  return nock(API)
    .post(`/app/installations/${installationId}/access_tokens`)
    .reply(201, {
      token: 'ghs_faketoken',
      expires_at: new Date(Date.now() + 3600_000).toISOString(),
      permissions: { pull_requests: 'write' },
    })
    .persist();
}

/** A minimal GitHub "PR file" object. */
export function prFile(filename, overrides = {}) {
  return {
    filename,
    status: 'modified',
    additions: 1,
    deletions: 0,
    changes: 1,
    patch: '@@ -1,1 +1,2 @@\n line\n+added',
    ...overrides,
  };
}
