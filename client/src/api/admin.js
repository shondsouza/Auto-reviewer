import { apiGet } from './client.js';

/**
 * Operator numbers (admins only; anyone else gets a 404 ApiError).
 * @param {AbortSignal} [signal]
 * @returns {Promise<object>}
 */
export async function fetchAdminStats(signal) {
  return (await apiGet('/api/admin/stats', {}, signal)).data;
}
