const SEVERITY_ORDER = { critical: 0, warning: 1, info: 2 };
// Reviews stored before confidence existed have none: rank them as "medium".
const CONFIDENCE_ORDER = { high: 0, medium: 1, low: 2 };
const confidenceRank = (c) => CONFIDENCE_ORDER[c.confidence] ?? CONFIDENCE_ORDER.medium;

/**
 * Sort comments by severity (critical, warning, info), then by confidence (high, medium, low),
 * and keep the first `limit`. Stable: otherwise equal comments keep their original order.
 * @template {{ severity: string, confidence?: string }} C
 * @param {C[]} comments
 * @param {number} limit
 * @returns {C[]}
 */
export function rankComments(comments, limit) {
  // Array.prototype.sort is stable (guaranteed since ES2019).
  return [...comments]
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        confidenceRank(a) - confidenceRank(b),
    )
    .slice(0, limit);
}

/**
 * Whether a finding is at least as sure as `min`.
 * @param {{ confidence?: string }} comment
 * @param {'high'|'medium'|'low'} min
 */
export function meetsConfidence(comment, min) {
  return confidenceRank(comment) <= CONFIDENCE_ORDER[min];
}
