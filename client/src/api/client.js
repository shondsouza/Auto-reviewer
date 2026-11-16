// The API is reached on the dashboard's own origin: the hosting layer forwards /api/* and /auth/*
// to the server, so the browser never makes a cross-site request and the session cookie is
// first-party. (Locally, the Vite dev server does the same forwarding.)
const baseUrl = () => window.location.origin;

// Render's free tier needs up to a minute to wake after idling, so be patient before giving up.
const TIMEOUT_MS = 60_000;

/** An API failure with a stable `code` the UI can switch on. */
export class ApiError extends Error {
  /**
   * @param {number} status HTTP status, or 0 when no response arrived
   * @param {string} code e.g. NOT_FOUND, VALIDATION_ERROR, NETWORK_ERROR
   * @param {string} message
   */
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/**
 * GET JSON from the API. Blank and undefined params are left out of the URL.
 * @param {string} path e.g. "/api/reviews"
 * @param {Record<string, string|number|undefined>} [params]
 * @param {AbortSignal} [signal] cancels the request (e.g. when the component unmounts)
 * @returns {Promise<any>} parsed JSON body
 * @throws {ApiError}
 */
export async function apiGet(path, params = {}, signal) {
  const url = new URL(path, baseUrl());
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '')
      url.searchParams.set(key, String(value));
  }

  const timeout = AbortSignal.timeout(TIMEOUT_MS);
  let response;
  try {
    response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  } catch (err) {
    if (signal?.aborted) throw err; // the caller cancelled: not an error to show
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach the server.');
  }

  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      response.status,
      body?.error?.code ?? 'HTTP_ERROR',
      body?.error?.message ?? `Request failed (${response.status})`,
    );
  }
  return body;
}
