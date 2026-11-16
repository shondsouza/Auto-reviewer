import { apiGet } from './client.js';

/**
 * One page of reviews.
 * @param {{ page?: number, limit?: number, repo?: string, severity?: string }} query
 * @param {AbortSignal} [signal]
 * @returns {Promise<{ data: object[], pagination: { page: number, limit: number, total: number, totalPages: number } }>}
 */
export function fetchReviews(query, signal) {
  return apiGet('/api/reviews', query, signal);
}

/**
 * One review with all its comments.
 * @param {string} id
 * @param {AbortSignal} [signal]
 * @returns {Promise<object>}
 */
export async function fetchReview(id, signal) {
  return (await apiGet(`/api/reviews/${encodeURIComponent(id)}`, {}, signal)).data;
}
