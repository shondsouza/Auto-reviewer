import { describe, expect, it } from 'vitest';
import { helpfulStat } from './helpful.js';

describe('helpfulStat', () => {
  it('shows a percentage and the vote count', () => {
    expect(helpfulStat({ votes: 4, rate: 0.75 })).toEqual({
      value: '75%',
      hint: 'based on 4 votes',
    });
    expect(helpfulStat({ votes: 1, rate: 1 })).toEqual({ value: '100%', hint: 'based on 1 vote' });
  });
  it('shows a dash, not 0%, when nobody has voted', () => {
    const none = { value: '—', hint: 'No votes yet' };
    expect(helpfulStat({ votes: 0, rate: null })).toEqual(none);
    expect(helpfulStat(undefined)).toEqual(none);
  });
});
