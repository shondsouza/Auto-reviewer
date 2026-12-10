import { describe, expect, it } from 'vitest';
import { meetsConfidence, rankComments } from '../../src/reviewer/rank.js';

const c = (severity, id) => ({ severity, id });

describe('rankComments', () => {
  it('orders critical, then warning, then info', () => {
    const ranked = rankComments([c('info', 1), c('critical', 2), c('warning', 3)], 10);
    expect(ranked.map((x) => x.severity)).toEqual(['critical', 'warning', 'info']);
  });

  it('keeps only the top `limit`, dropping the least severe', () => {
    const ranked = rankComments([c('info', 1), c('warning', 2), c('critical', 3), c('info', 4)], 2);
    expect(ranked.map((x) => x.id)).toEqual([3, 2]);
  });

  it('is stable for equal severities', () => {
    const ranked = rankComments([c('warning', 1), c('warning', 2), c('warning', 3)], 3);
    expect(ranked.map((x) => x.id)).toEqual([1, 2, 3]);
  });

  it('does not mutate its input and handles empty lists', () => {
    const input = [c('info', 1), c('critical', 2)];
    rankComments(input, 1);
    expect(input.map((x) => x.id)).toEqual([1, 2]);
    expect(rankComments([], 5)).toEqual([]);
  });

  it('breaks severity ties by confidence, treating a missing one as medium', () => {
    const ranked = rankComments(
      [
        { severity: 'warning', confidence: 'low', id: 1 },
        { severity: 'warning', id: 2 },
        { severity: 'warning', confidence: 'high', id: 3 },
        { severity: 'critical', confidence: 'low', id: 4 },
      ],
      4,
    );
    // Severity still comes first: a low-confidence critical outranks a high-confidence warning.
    expect(ranked.map((x) => x.id)).toEqual([4, 3, 2, 1]);
  });
});

describe('meetsConfidence', () => {
  it('keeps findings at or above the minimum', () => {
    expect(meetsConfidence({ confidence: 'high' }, 'medium')).toBe(true);
    expect(meetsConfidence({ confidence: 'medium' }, 'medium')).toBe(true);
    expect(meetsConfidence({ confidence: 'low' }, 'medium')).toBe(false);
    expect(meetsConfidence({ confidence: 'low' }, 'low')).toBe(true);
    expect(meetsConfidence({ confidence: 'medium' }, 'high')).toBe(false);
    expect(meetsConfidence({}, 'medium')).toBe(true);
  });
});
