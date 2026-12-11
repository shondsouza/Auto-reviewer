import { z } from 'zod';
import { logger } from '../config/logger.js';
import { getDeliveryPayload, listRecentDeliveries, redeliver } from '../github/index.js';

const WINDOW_MS = 60 * 60 * 1000; // only deliveries from the last hour are worth recovering
const RECOVERABLE_EVENTS = new Set(['pull_request', 'installation', 'installation_repositories']);
const MAX_REDELIVERIES = 10;
const REPO_EVENT = 'installation_repositories';

/** 2xx = handled. 4xx = our server rejected it on purpose (retrying cannot help). */
const isRetryable = (statusCode) =>
  statusCode === null || statusCode < 200 || statusCode >= 500 || statusCode === 408;
const succeeded = (statusCode) => statusCode !== null && statusCode >= 200 && statusCode < 300;

// The fields of an installation_repositories payload needed to tell whether a removal is stale.
const repoIds = z.array(z.object({ id: z.number().int().positive() })).default([]);
const repoChangePayload = z.object({
  action: z.string(),
  installation: z.object({ id: z.number().int().positive() }),
  repositories_added: repoIds,
  repositories_removed: repoIds,
});

/**
 * On a free host that sleeps, the first webhook after a nap can time out, and GitHub does not
 * retry by itself. At start-up, ask GitHub for this App's recent deliveries and request a
 * redelivery of the `pull_request` and install/uninstall ones that failed. Safe to repeat: a commit is only ever
 * reviewed once (unique index), and a delivery that later succeeded is skipped here. A failed
 * "repositories removed" delivery is also skipped when every repo it removed was added back
 * later (see isStaleRemoval).
 * Never throws; recovery is best-effort.
 * @param {Date} [now] injectable for tests
 * @returns {Promise<number>} how many redeliveries were requested
 */
export async function recoverMissedDeliveries(now = new Date()) {
  try {
    // Sorted here rather than trusting the API's order: everything below relies on newest first.
    const recent = (await listRecentDeliveries())
      .filter(
        (d) =>
          RECOVERABLE_EVENTS.has(d.event) && now.getTime() - d.deliveredAt.getTime() <= WINDOW_MS,
      )
      .sort((a, b) => b.deliveredAt.getTime() - a.deliveredAt.getTime());
    // A redelivery shares its guid with the original, so judge each guid by its best attempt.
    const handled = new Set(recent.filter((d) => !isRetryable(d.statusCode)).map((d) => d.guid));
    const failed = new Map();
    for (const d of recent) {
      if (!handled.has(d.guid) && !failed.has(d.guid)) failed.set(d.guid, d); // newest attempt
    }

    const toRetry = [];
    const isStale = staleRemovalCheck(recent);
    for (const d of failed.values()) {
      if (d.event === REPO_EVENT && (await isStale(d))) {
        logger.info({ deliveryId: d.guid }, 'skipping failed repo removal: repos added back since');
        continue;
      }
      toRetry.push(d);
    }

    const picked = toRetry.slice(0, MAX_REDELIVERIES);
    let requested = 0;
    for (const d of picked) {
      try {
        await redeliver(d.id);
        requested += 1;
      } catch (err) {
        logger.warn({ err, deliveryId: d.guid }, 'could not request redelivery');
      }
    }
    logger.info(
      { requested, failedFound: failed.size, toRetry: toRetry.length },
      'checked for missed webhook deliveries',
    );
    return requested;
  } catch (err) {
    logger.warn({ err }, 'could not check for missed webhook deliveries');
    return 0;
  }
}

/**
 * Build a check for "this failed installation_repositories delivery is a stale removal": it removed
 * repos that a later, successful "added" delivery gave back to the same installation. Replaying it
 * would delete the re-added repos' reviews and block them. Only removals are ever skipped, and
 * only when proven: losing a deletion is worse than replaying a stale one. `installation` events
 * are always replayed: a reinstall has a new id, and a replayed `created` is already harmless.
 *
 * The delivery list has no payloads, so they are fetched one by one, and only when called (no
 * cost on the usual path, with no failed repo change). Any fetch that fails counts as "not proven".
 * @param {import('../github/deliveries.js').Delivery[]} recent newest first
 * @returns {(failed: import('../github/deliveries.js').Delivery) => Promise<boolean>}
 */
function staleRemovalCheck(recent) {
  // When each event really happened: its first attempt (a redelivery is stamped later).
  const firstSentAt = new Map();
  for (const d of recent) firstSentAt.set(d.guid, d.deliveredAt.getTime()); // oldest wins

  // One successful attempt per guid: any attempt id returns the same payload.
  const successes = new Map();
  for (const d of recent) {
    if (d.event === REPO_EVENT && succeeded(d.statusCode) && !successes.has(d.guid))
      successes.set(d.guid, d);
  }

  const payloads = new Map(); // delivery id -> Promise<payload | null>
  const payloadOf = (d) => {
    if (!payloads.has(d.id)) {
      payloads.set(
        d.id,
        getDeliveryPayload(d.id).then(
          (raw) => repoChangePayload.safeParse(raw).data ?? null,
          (err) => {
            logger.warn({ err, deliveryId: d.guid }, 'could not read delivery payload');
            return null;
          },
        ),
      );
    }
    return payloads.get(d.id);
  };

  return async (failed) => {
    const removal = await payloadOf(failed);
    if (removal?.action !== 'removed' || removal.repositories_removed.length === 0) return false;
    const sentAt = firstSentAt.get(failed.guid);
    const readded = new Set();
    for (const d of successes.values()) {
      if (firstSentAt.get(d.guid) <= sentAt) continue;
      const added = await payloadOf(d);
      if (added?.action !== 'added' || added.installation.id !== removal.installation.id) continue;
      for (const r of added.repositories_added) readded.add(r.id);
    }
    return removal.repositories_removed.every((r) => readded.has(r.id));
  };
}
