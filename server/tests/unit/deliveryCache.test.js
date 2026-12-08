import { describe, expect, it } from 'vitest';
import { createDeliveryCache } from '../../src/webhook/deliveryCache.js';

describe('createDeliveryCache', () => {
  it('reports false on first sight and true afterwards', () => {
    const cache = createDeliveryCache();
    expect(cache.isDuplicate('a')).toBe(false);
    expect(cache.isDuplicate('a')).toBe(true);
    expect(cache.isDuplicate('b')).toBe(false);
  });

  it('evicts the oldest ids beyond maxSize', () => {
    const cache = createDeliveryCache(2);
    cache.isDuplicate('a');
    cache.isDuplicate('b');
    cache.isDuplicate('c'); // evicts a
    expect(cache.isDuplicate('b')).toBe(true);
    expect(cache.isDuplicate('a')).toBe(false);
  });

  it('forget lets the same id through again', () => {
    const cache = createDeliveryCache();
    cache.isDuplicate('a');
    cache.forget('a');
    expect(cache.isDuplicate('a')).toBe(false);
    expect(cache.isDuplicate('a')).toBe(true);
  });
});
