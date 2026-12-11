/**
 * Failure of one LLM provider call, normalised so the rest of the reviewer does not need
 * to know which SDK threw. `message` is safe to store and show (no SDK text, which can
 * echo parts of API keys); the raw SDK message is kept in `detail` for logs only.
 */
export class ProviderError extends Error {
  /**
   * @param {string} provider 'groq' | 'gemini'
   * @param {{ status?: number, retryAfterMs?: number, detail?: string }} info
   */
  constructor(provider, { status, retryAfterMs, detail } = {}) {
    super(`${provider} request failed (${status ? `HTTP ${status}` : 'network or timeout'})`);
    this.name = 'ProviderError';
    this.provider = provider;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.detail = detail;
  }

  /** Worth retrying: rate limited, server-side trouble, or no HTTP response at all (timeout, network). */
  get retryable() {
    return (
      this.status === undefined || this.status === 408 || this.status === 429 || this.status >= 500
    );
  }
}

/**
 * Parse how long the provider asked us to wait. Groq sends a `retry-after` header (seconds);
 * Gemini puts `"retryDelay": "34s"` inside the error body.
 * @param {{ headers?: { get?: (name: string) => string | null }, message?: string }} err
 * @returns {number|undefined} milliseconds
 */
function parseRetryAfterMs(err) {
  const header = err.headers?.get?.('retry-after');
  if (header) {
    const seconds = Number(header);
    if (Number.isFinite(seconds)) return Math.round(seconds * 1000);
    const date = Date.parse(header);
    if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  }
  const delay = /"retryDelay":\s*"(\d+(?:\.\d+)?)s"/.exec(err.message ?? '');
  return delay ? Math.round(Number(delay[1]) * 1000) : undefined;
}

/**
 * Convert anything an SDK threw into a ProviderError.
 * @param {string} provider
 * @param {unknown} err
 * @returns {ProviderError}
 */
/** @type {(provider: string, err: any) => ProviderError} */
export function toProviderError(provider, err) {
  if (err instanceof ProviderError) return err;
  return new ProviderError(provider, {
    status: typeof err?.status === 'number' ? err.status : undefined,
    retryAfterMs: parseRetryAfterMs(err ?? {}),
    detail: String(err?.message ?? err).slice(0, 300),
  });
}
