import { describe, expect, it } from 'vitest';
import { rankComments } from '../../src/reviewer/rank.js';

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
});
