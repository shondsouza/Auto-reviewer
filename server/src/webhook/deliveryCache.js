/**
 * Bounded in-memory record of delivery IDs already handled. First line of defence
 * against GitHub redeliveries; the DB unique index (Phase 6) is the durable one.
 * @param {number} [maxSize=1000] oldest IDs are evicted first
 * @returns {{ isDuplicate(deliveryId: string): boolean }} records the ID on first sight
 */
export function createDeliveryCache(maxSize = 1000) {
  // A Set iterates in insertion order, so the first entry is always the oldest.
  const seen = new Set();
  return {
    isDuplicate(deliveryId) {
      if (seen.has(deliveryId)) return true;
      seen.add(deliveryId);
      if (seen.size > maxSize) seen.delete(seen.values().next().value);
      return false;
    },
  };
}
