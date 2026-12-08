import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProviderError, toProviderError } from '../../src/reviewer/providers/errors.js';

const headers = (values) => ({ get: (name) => values[name.toLowerCase()] ?? null });

describe('ProviderError', () => {
  it('names the provider and status without any SDK text', () => {
    const err = new ProviderError('groq', { status: 503, detail: 'key gsk_secret leaked here' });
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe('ProviderError');
    expect(err.message).toBe('groq request failed (HTTP 503)');
    expect(err.message).not.toContain('gsk_');
    expect(err.detail).toContain('gsk_secret');
  });

  it('describes a missing status as a network or timeout failure', () => {
    expect(new ProviderError('gemini').message).toBe('gemini request failed (network or timeout)');
  });

  it.each([
    [undefined, true],
    [408, true],
    [429, true],
    [500, true],
    [503, true],
    [400, false],
    [401, false],
    [403, false],
    [404, false],
  ])('status %s is retryable: %s', (status, retryable) => {
    expect(new ProviderError('groq', { status }).retryable).toBe(retryable);
  });
});

describe('toProviderError', () => {
  afterEach(() => vi.useRealTimers());

  it('returns a ProviderError unchanged', () => {
    const original = new ProviderError('groq', { status: 429 });
    expect(toProviderError('gemini', original)).toBe(original);
  });

  it('keeps a numeric status and ignores anything else', () => {
    expect(toProviderError('groq', { status: 429, message: 'x' }).status).toBe(429);
    expect(toProviderError('groq', { status: '429', message: 'x' }).status).toBeUndefined();
  });

  it('reads retry-after in seconds, including fractions', () => {
    const err = { status: 429, headers: headers({ 'retry-after': '1.5' }) };
    expect(toProviderError('groq', err).retryAfterMs).toBe(1500);
  });

  it('reads retry-after given as an HTTP date', () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z') });
    const err = {
      status: 429,
      headers: headers({ 'retry-after': 'Tue, 01 Dec 2026 10:00:20 GMT' }),
    };
    expect(toProviderError('groq', err).retryAfterMs).toBe(20_000);
  });

  it('never returns a negative wait for a date in the past', () => {
    vi.useFakeTimers({ now: new Date('2026-12-01T10:00:00Z') });
    const err = {
      status: 429,
      headers: headers({ 'retry-after': 'Tue, 01 Dec 2026 09:59:00 GMT' }),
    };
    expect(toProviderError('groq', err).retryAfterMs).toBe(0);
  });

  it('falls back to retryDelay in the message when the header is unusable', () => {
    const err = {
      status: 429,
      headers: headers({ 'retry-after': 'soon' }),
      message: '{"error":{"details":[{"retryDelay": "2.5s"}]}}',
    };
    expect(toProviderError('gemini', err).retryAfterMs).toBe(2500);
  });

  it('has no wait when the provider gave none', () => {
    expect(toProviderError('groq', { status: 500, message: 'oops' }).retryAfterMs).toBeUndefined();
  });

  it('copes with non-Error throws', () => {
    for (const thrown of [undefined, null, 'plain string', 42]) {
      const err = toProviderError('groq', thrown);
      expect(err).toBeInstanceOf(ProviderError);
      expect(err.status).toBeUndefined();
      expect(err.retryable).toBe(true);
      expect(err.detail).toBe(String(thrown));
    }
  });

  it('keeps at most 300 characters of SDK detail', () => {
    const err = toProviderError('groq', { message: 'x'.repeat(1000) });
    expect(err.detail).toHaveLength(300);
  });
});
