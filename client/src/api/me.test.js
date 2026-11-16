import { describe, expect, it, vi } from 'vitest';
import { mockApi } from '../test/mockApi.js';
import { fetchMe, loginUrl, logout } from './me.js';

describe('fetchMe', () => {
  it('returns the account state from /api/me', async () => {
    mockApi({ '/api/me': { data: { authEnabled: true, user: null, repoCount: 0 } } });
    expect(await fetchMe()).toEqual({ authEnabled: true, user: null, repoCount: 0 });
  });
});

describe('loginUrl', () => {
  it('sends the visitor back to the page they were on, URL-encoded', () => {
    expect(loginUrl('/reviews/abc?x=1&y=2')).toBe(
      '/auth/login?returnTo=%2Freviews%2Fabc%3Fx%3D1%26y%3D2',
    );
    expect(loginUrl('/')).toBe('/auth/login?returnTo=%2F');
  });
});

describe('logout', () => {
  it('POSTs to /auth/logout on the page origin', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    await logout();
    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(String(url)).pathname).toBe('/auth/logout');
    expect(new URL(String(url)).origin).toBe(window.location.origin);
    expect(init.method).toBe('POST');
  });

  it('fails when the server refuses, so the UI can say so', async () => {
    mockApi({ '/auth/logout': { status: 403, body: { error: { code: 'FORBIDDEN' } } } });
    await expect(logout()).rejects.toThrow(/403/);
  });
});
