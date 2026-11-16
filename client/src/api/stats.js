import { apiGet } from './client.js';

/**
 * Dashboard totals, breakdowns and the 30-day series.
 * @param {AbortSignal} [signal]
 * @returns {Promise<object>}
 */
export async function fetchStats(signal) {
  return (await apiGet('/api/stats', {}, signal)).data;
}
