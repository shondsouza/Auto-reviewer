// Uptime check for the API's /health endpoint. No dependencies, so a CI job can run it with
// plain `node` and no install step.
//   HEALTH_URL=https://<api>/health node scripts/check-health.js   -> exit 0 healthy, 1 not
import { fileURLToPath } from 'node:url';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** One attempt. The endpoint always answers 200, so the `status` field decides, not the code. */
async function attemptOnce(url, fetchImpl, timeoutMs) {
  let res;
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
  } catch (err) {
    return { ok: false, reason: err?.name === 'TimeoutError' ? 'timeout' : 'network_error' };
  }
  if (res.status !== 200) return { ok: false, reason: `http_${res.status}` };
  let body;
  try {
    body = await res.json();
  } catch {
    return { ok: false, reason: 'not_json' };
  }
  const status = typeof body?.status === 'string' ? body.status.slice(0, 20) : 'missing';
  return status === 'ok' ? { ok: true, reason: 'ok' } : { ok: false, reason: `status_${status}` };
}

/**
 * Check the health endpoint, retrying because a sleeping free-tier instance needs ~30 s to wake.
 * @param {{ url: string, fetchImpl?: typeof fetch, attempts?: number, delayMs?: number,
 *   timeoutMs?: number }} options
 * @returns {Promise<{ ok: boolean, reason: string }>} a short reason code, never response content
 */
export async function checkHealth({
  url,
  fetchImpl = fetch,
  attempts = 3,
  delayMs = 15_000,
  timeoutMs = 20_000,
}) {
  let result = { ok: false, reason: 'no_attempts' };
  for (let i = 0; i < attempts; i++) {
    if (i > 0) await sleep(delayMs);
    result = await attemptOnce(url, fetchImpl, timeoutMs);
    if (result.ok) return result;
  }
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const url = process.env.HEALTH_URL;
  if (!url) {
    console.error('HEALTH_URL is not set');
    process.exit(1);
  }
  const { ok, reason } = await checkHealth({ url });
  console.log(ok ? 'healthy' : `unhealthy: ${reason}`);
  process.exit(ok ? 0 : 1);
}
