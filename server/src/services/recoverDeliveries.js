import { logger } from '../config/logger.js';
import { listRecentDeliveries, redeliver } from '../github/index.js';

const WINDOW_MS = 60 * 60 * 1000; // only deliveries from the last hour are worth recovering
const RECOVERABLE_EVENTS = new Set(['pull_request', 'installation', 'installation_repositories']);
const MAX_REDELIVERIES = 10;

/** 2xx = handled. 4xx = our server rejected it on purpose (retrying cannot help). */
const isRetryable = (statusCode) =>
  statusCode === null || statusCode < 200 || statusCode >= 500 || statusCode === 408;

/**
 * On a free host that sleeps, the first webhook after a nap can time out, and GitHub does not
 * retry by itself. At start-up, ask GitHub for this App's recent deliveries and request a
 * redelivery of the `pull_request` and install/uninstall ones that failed. Safe to repeat: a commit is only ever
 * reviewed once (unique index), and a delivery that later succeeded is skipped here.
 * Never throws; recovery is best-effort.
 * @param {Date} [now] injectable for tests
 * @returns {Promise<number>} how many redeliveries were requested
 */
export async function recoverMissedDeliveries(now = new Date()) {
  try {
    const recent = (await listRecentDeliveries()).filter(
      (d) => RECOVERABLE_EVENTS.has(d.event) && now - d.deliveredAt <= WINDOW_MS,
    );
    // A redelivery shares its guid with the original, so judge each guid by its best attempt.
    const handled = new Set(recent.filter((d) => !isRetryable(d.statusCode)).map((d) => d.guid));
    const toRetry = new Map();
    for (const d of recent) {
      if (!handled.has(d.guid) && !toRetry.has(d.guid)) toRetry.set(d.guid, d); // newest first
    }

    const picked = [...toRetry.values()].slice(0, MAX_REDELIVERIES);
    let requested = 0;
    for (const d of picked) {
      try {
        await redeliver(d.id);
        requested += 1;
      } catch (err) {
        logger.warn({ err, deliveryId: d.guid }, 'could not request redelivery');
      }
    }
    logger.info({ requested, failedFound: toRetry.size }, 'checked for missed webhook deliveries');
    return requested;
  } catch (err) {
    logger.warn({ err }, 'could not check for missed webhook deliveries');
    return 0;
  }
}
