import { getAppOctokit } from './client.js';

/**
 * @typedef {Object} Delivery
 * @property {number} id delivery id used to request a redelivery
 * @property {string} guid X-GitHub-Delivery value; shared by a delivery and its redeliveries
 * @property {string} event
 * @property {number|null} statusCode HTTP status our server answered with (0 or -1 for no answer)
 * @property {Date} deliveredAt
 */

/**
 * Recent webhook deliveries of this App, newest first (one page, up to 100).
 * @returns {Promise<Delivery[]>}
 */
export async function listRecentDeliveries() {
  const { data } = await getAppOctokit().request('GET /app/hook/deliveries', { per_page: 100 });
  return data.map((d) => ({
    id: Number(d.id),
    guid: d.guid,
    event: d.event,
    statusCode: typeof d.status_code === 'number' ? d.status_code : null,
    deliveredAt: new Date(d.delivered_at),
  }));
}

/**
 * The JSON payload GitHub sent in one delivery attempt. One API call per delivery, so callers
 * only ask when the listing alone cannot decide.
 * @param {number} deliveryId
 * @returns {Promise<unknown>} the parsed payload, or null if GitHub did not return one
 */
export async function getDeliveryPayload(deliveryId) {
  const { data } = await getAppOctokit().request('GET /app/hook/deliveries/{delivery_id}', {
    delivery_id: deliveryId,
  });
  return data.request?.payload ?? null;
}

/**
 * Ask GitHub to send a delivery again (GitHub's documented recovery for missed webhooks).
 * @param {number} deliveryId
 * @returns {Promise<void>}
 */
export async function redeliver(deliveryId) {
  await getAppOctokit().request('POST /app/hook/deliveries/{delivery_id}/attempts', {
    delivery_id: deliveryId,
  });
}
