import { describe, expect, it, vi } from 'vitest';
import { checkHealth } from '../../scripts/check-health.js';

const URL_ = 'https://api.example.test/health';
const json = (body, status = 200) => ({ status, json: async () => body });
const fast = { delayMs: 1, timeoutMs: 1000 };

describe('checkHealth', () => {
  it('is healthy when the answer is 200 with status "ok"', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ status: 'ok', db: 'connected' }));
    expect(await checkHealth({ url: URL_, fetchImpl, ...fast })).toEqual({
      ok: true,
      reason: 'ok',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('treats status "degraded" as a failure even though the code is 200', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ status: 'degraded' }));
    expect(await checkHealth({ url: URL_, fetchImpl, attempts: 2, ...fast })).toEqual({
      ok: false,
      reason: 'status_degraded',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('fails on a non-200 answer', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ status: 'ok' }, 503));
    expect((await checkHealth({ url: URL_, fetchImpl, attempts: 1, ...fast })).reason).toBe(
      'http_503',
    );
  });

  it('fails on a body that is not JSON', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => {
        throw new SyntaxError('bad');
      },
    });
    expect((await checkHealth({ url: URL_, fetchImpl, attempts: 1, ...fast })).reason).toBe(
      'not_json',
    );
  });

  it('fails when the body has no status field', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({}));
    expect((await checkHealth({ url: URL_, fetchImpl, attempts: 1, ...fast })).reason).toBe(
      'status_missing',
    );
  });

  it('retries after a timeout or network error and succeeds (cold start)', async () => {
    const timeout = Object.assign(new Error('t'), { name: 'TimeoutError' });
    const fetchImpl = vi
      .fn()
      .mockRejectedValueOnce(timeout)
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(json({ status: 'ok' }));
    expect(await checkHealth({ url: URL_, fetchImpl, attempts: 3, ...fast })).toEqual({
      ok: true,
      reason: 'ok',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('reports the last reason when every attempt fails', async () => {
    const timeout = Object.assign(new Error('t'), { name: 'TimeoutError' });
    const fetchImpl = vi.fn().mockRejectedValue(timeout);
    expect(await checkHealth({ url: URL_, fetchImpl, attempts: 3, ...fast })).toEqual({
      ok: false,
      reason: 'timeout',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('never includes response content in the reason', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json({ status: 'secret-token-value-here-123456' }));
    const { reason } = await checkHealth({ url: URL_, fetchImpl, attempts: 1, ...fast });
    expect(reason.length).toBeLessThanOrEqual('status_'.length + 20);
  });
});
