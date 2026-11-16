import { describe, expect, it, vi } from 'vitest';
import { mockApi, paramsOf } from '../test/mockApi.js';
import { ApiError, apiGet } from './client.js';

describe('apiGet', () => {
  it('requests the path on the page origin (same-origin: no CORS, the session cookie is first-party)', async () => {
    const fetchMock = mockApi({ '/api/stats': { data: { ok: true } } });
    expect(await apiGet('/api/stats')).toEqual({ data: { ok: true } });
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${window.location.origin}/api/stats`);
  });

  it('sends params and leaves out blank or undefined ones', async () => {
    const fetchMock = mockApi({ '/api/reviews': { data: [] } });
    await apiGet('/api/reviews', { page: 2, repo: '', severity: undefined, limit: 20 });
    expect(paramsOf(fetchMock, '/api/reviews')).toEqual({ page: '2', limit: '20' });
  });

  it('leaves credentials at the browser default: the session cookie goes to the same origin only', async () => {
    const fetchMock = mockApi({ '/api/stats': { data: {} } });
    await apiGet('/api/stats');
    expect(fetchMock.mock.calls[0][1]?.credentials).toBeUndefined();
  });

  it('turns an error response into an ApiError with the server code and message', async () => {
    mockApi({
      '/api/reviews': {
        status: 400,
        body: { error: { code: 'VALIDATION_ERROR', message: 'Invalid query' } },
      },
    });
    await expect(apiGet('/api/reviews')).rejects.toMatchObject({
      name: 'ApiError',
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid query',
    });
  });

  it('copes with an error response that is not JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Bad gateway</html>', { status: 502 })),
    );
    await expect(apiGet('/api/stats')).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' });
  });

  it('turns a network failure into a NETWORK_ERROR', async () => {
    mockApi({ '/api/stats': new TypeError('Failed to fetch') });
    const error = await apiGet('/api/stats').catch((e) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });

  it('rethrows the abort (not an ApiError) when the caller cancels', async () => {
    const controller = new AbortController();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url, { signal }) => {
        await new Promise((_, reject) =>
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
        );
      }),
    );
    const pending = apiGet('/api/stats', {}, controller.signal).catch((e) => e);
    controller.abort();
    expect(await pending).toMatchObject({ name: 'AbortError' });
  });
});
