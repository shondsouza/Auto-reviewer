const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 };

/**
 * Sort comments by severity (critical, warning, info) and keep the first `limit`.
 * Stable: comments of equal severity keep their original order.
 * @template {{ severity: string }} C
 * @param {C[]} comments
 * @param {number} limit
 * @returns {C[]}
 */
export function rankComments(comments, limit) {
  // Array.prototype.sort is stable (guaranteed since ES2019).
  return [...comments]
    .sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity])
    .slice(0, limit);
}
