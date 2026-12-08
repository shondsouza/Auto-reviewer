/**
 * Bounded in-memory record of delivery IDs already handled. First line of defence
 * against GitHub redeliveries; the database's unique index is the durable one.
 * @param {number} [maxSize=1000] oldest IDs are evicted first
 * @returns {{ isDuplicate(deliveryId: string): boolean, forget(deliveryId: string): void }}
 *   isDuplicate records the ID on first sight; forget drops it again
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
    // For a delivery whose handling failed: GitHub's redelivery of it must be handled again.
    forget(deliveryId) {
      seen.delete(deliveryId);
    },
  };
}
