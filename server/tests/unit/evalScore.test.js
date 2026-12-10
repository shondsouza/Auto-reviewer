import { describe, expect, it } from 'vitest';
import { loadCases } from '../../eval/cases.js';
import { lostBugs, matchFindings, scoreResults } from '../../eval/score.js';

const bug = (line, ...categories) => ({
  line,
  categories: categories.length ? categories : ['bug'],
});
const finding = (line, over = {}) => ({
  line,
  category: 'bug',
  confidence: 'high',
  message: 'm',
  ...over,
});

describe('matchFindings', () => {
  it('matches within one line, preferring the exact line, and uses each bug once', () => {
    const expected = [bug(5)];
    const matches = matchFindings([finding(4), finding(5), finding(9)], expected);
    expect(matches.map((m) => m.expected)).toEqual([null, expected[0], null]);
  });
});

describe('matchFindings with two findings near one bug', () => {
  it('gives the bug to the finding with the right category, not just the closest line', () => {
    const expected = [bug(8, 'security')];
    const findings = [finding(7, { category: 'security' }), finding(8)];
    expect(matchFindings(findings, expected).map((m) => m.expected)).toEqual([expected[0], null]);
  });
});

describe('lostBugs', () => {
  it('reports a discarded finding only when no kept one covered that bug', () => {
    const lost = lostBugs([
      { id: 'lost', expected: [bug(3)], findings: [], rejected: [finding(3)] },
      { id: 'covered', expected: [bug(3)], findings: [finding(3)], rejected: [finding(3)] },
      { id: 'noise', expected: [], findings: [], rejected: [finding(1)] },
    ]);
    expect(lost.map((l) => l.id)).toEqual(['lost']);
  });
});

describe('scoreResults', () => {
  const score = scoreResults([
    { id: 'hit', expected: [bug(3, 'security')], findings: [finding(3)] },
    { id: 'miss', expected: [bug(2)], findings: [] },
    { id: 'noisy', expected: [], findings: [finding(1, { confidence: 'low' })] },
    { id: 'quiet', expected: [], findings: [] },
    { id: 'down', expected: [bug(1)], findings: [], error: 'all_providers_failed' },
  ]);

  it('computes precision, recall and the false-positive rate on clean cases', () => {
    expect(score.precision).toBe(0.5);
    expect(score.recall).toBe(0.5);
    expect(score.cleanFalsePositiveRate).toBe(0.5);
    expect(score.findingsPerCase).toBe(0.5);
  });

  it('does not count a case that was never reviewed as a miss', () => {
    expect(score.cases).toBe(4);
    expect(score.errored).toEqual([{ id: 'down', error: 'all_providers_failed' }]);
    expect(score.missed).toEqual([{ id: 'miss', line: 2, category: 'bug' }]);
  });

  it('breaks results down by confidence and category, and scores the category separately', () => {
    expect(score.byConfidence).toEqual({
      high: { findings: 1, correct: 1 },
      low: { findings: 1, correct: 0 },
    });
    expect(score.byCategory).toEqual({
      security: { expected: 1, found: 1 },
      bug: { expected: 1, found: 0 },
    });
    expect(score.categoryAccuracy).toBe(0);
  });

  it('reports "no data" as null instead of dividing by zero', () => {
    expect(scoreResults([])).toMatchObject({
      precision: null,
      recall: null,
      cleanFalsePositiveRate: null,
    });
  });
});

describe('the labelled cases', () => {
  const cases = loadCases();

  it('label only lines the diff really adds, so every bug can be reported', () => {
    for (const c of cases) {
      for (const e of c.expected) expect(c.file.addedLines, c.id).toContain(e.line);
    }
  });

  it('have unique ids, and include clean changes to measure false positives', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    expect(cases.filter((c) => c.expected.length === 0).length).toBeGreaterThanOrEqual(5);
  });

  it('have hunk headers that agree with their lines', () => {
    for (const c of cases) {
      const [, oldCount, newCount] = /^@@ -\d+,(\d+) \+\d+,(\d+) @@$/.exec(c.patch[0]);
      const body = c.patch.slice(1);
      expect(body.filter((l) => !l.startsWith('+')).length, c.id).toBe(Number(oldCount));
      expect(body.filter((l) => !l.startsWith('-')).length, c.id).toBe(Number(newCount));
    }
  });
});
