import { describe, expect, it, vi } from 'vitest';
import { reviewFilesWithinBudget } from '../../src/services/reviewFiles.js';

const file = (path) => ({ path });
const ok = (f) => ({ path: f.path, comments: [], provider: 'groq', error: null });

describe('reviewFilesWithinBudget', () => {
  it('reviews every file in order when there is time', async () => {
    const review = vi.fn(async (f) => ok(f));
    const results = await reviewFilesWithinBudget([file('a'), file('b')], 10_000, review);
    expect(results.map((r) => r.path)).toEqual(['a', 'b']);
    expect(results.every((r) => r.error === null)).toBe(true);
  });

  it('stops calling the LLM once the budget is spent and reports the rest as failed', async () => {
    const review = vi.fn(async (f) => {
      await new Promise((r) => setTimeout(r, 40));
      return ok(f);
    });
    const results = await reviewFilesWithinBudget([file('a'), file('b'), file('c')], 30, review);
    expect(review).toHaveBeenCalledTimes(1);
    expect(results).toEqual([
      ok(file('a')),
      { path: 'b', comments: [], provider: null, error: 'time_budget_exceeded' },
      { path: 'c', comments: [], provider: null, error: 'time_budget_exceeded' },
    ]);
  });

  it('handles an empty list', async () => {
    expect(await reviewFilesWithinBudget([], 1000, vi.fn())).toEqual([]);
  });
});
