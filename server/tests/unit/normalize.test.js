import { describe, expect, it } from 'vitest';
import { normalizeComments } from '../../src/reviewer/normalize.js';

const ctx = { path: 'src/a.js', addedLines: [2, 3, 10], limit: 3 };
const raw = (over = {}) => ({
  line: 2,
  severity: 'warning',
  category: 'bug',
  message: 'Problem.',
  suggestion: '',
  ...over,
});

describe('normalizeComments', () => {
  it('attaches the path and keeps comments on added lines', () => {
    const { comments, dropped } = normalizeComments([raw({ line: 3 })], ctx);
    expect(comments).toEqual([
      { path: 'src/a.js', line: 3, severity: 'warning', category: 'bug', message: 'Problem.' },
    ]);
    expect(dropped).toBe(0);
  });

  it('keeps the confidence, and drops findings below the minimum without counting them as invalid', () => {
    const { comments, dropped, unsure } = normalizeComments(
      [
        raw({ line: 2, confidence: 'high' }),
        raw({ line: 3, confidence: 'low' }),
        raw({ line: 10, confidence: 'medium' }),
      ],
      { ...ctx, minConfidence: 'medium' },
    );
    expect(comments.map((c) => [c.line, c.confidence])).toEqual([
      [2, 'high'],
      [10, 'medium'],
    ]);
    expect(unsure).toBe(1);
    expect(dropped).toBe(0);
  });

  it('drops hallucinated lines: outside the diff, context lines, zero and negative', () => {
    // 1 is a context line in the file, 99 does not exist
    const { comments, dropped } = normalizeComments(
      [raw({ line: 1 }), raw({ line: 99 }), raw({ line: 0 }), raw({ line: -4 }), raw({ line: 2 })],
      ctx,
    );
    expect(comments.map((c) => c.line)).toEqual([2]);
    expect(dropped).toBe(4);
  });

  it('turns an empty suggestion into no suggestion, and keeps a real one', () => {
    const { comments } = normalizeComments(
      [raw({ line: 2, suggestion: '  ' }), raw({ line: 3, suggestion: 'use await' })],
      ctx,
    );
    expect(comments[0]).not.toHaveProperty('suggestion');
    expect(comments[1].suggestion).toBe('use await');
  });

  it('defuses @mentions so the bot cannot ping people', () => {
    const { comments } = normalizeComments(
      [raw({ message: 'Ask @octocat and @org/team-x', suggestion: 'cc @bob' })],
      ctx,
    );
    expect(comments[0].message).not.toMatch(/@octocat|@org/);
    expect(comments[0].message.replaceAll('​', '')).toBe('Ask @octocat and @org/team-x');
    expect(comments[0].suggestion).not.toContain('@bob');
  });

  it('does not touch an @ that is not a mention', () => {
    const { comments } = normalizeComments([raw({ message: 'Use a @ symbol alone: @' })], ctx);
    expect(comments[0].message).toBe('Use a @ symbol alone: @');
  });

  it('truncates very long messages', () => {
    const { comments } = normalizeComments([raw({ message: 'x'.repeat(5000) })], ctx);
    expect(comments[0].message).toHaveLength(600);
    expect(comments[0].message.endsWith('…')).toBe(true);
  });

  it('drops empty messages and exact duplicates', () => {
    const { comments } = normalizeComments([raw({ message: '   ' }), raw(), raw()], ctx);
    expect(comments).toHaveLength(1);
  });

  it('keeps the most severe comments up to the limit', () => {
    const input = [
      raw({ line: 2, severity: 'info', message: 'a' }),
      raw({ line: 3, severity: 'critical', message: 'b' }),
      raw({ line: 10, severity: 'warning', message: 'c' }),
      raw({ line: 2, severity: 'warning', message: 'd' }),
    ];
    const { comments } = normalizeComments(input, { ...ctx, limit: 2 });
    expect(comments.map((c) => c.message)).toEqual(['b', 'c']);
  });
});

describe('evidence and hedging', () => {
  const addedCode = new Map([[4, '  const user = users.find(match);']]);
  const raw = (over) => ({
    line: 4,
    severity: 'warning',
    category: 'bug',
    confidence: 'high',
    message: 'The result is used without a check.',
    evidence: 'users.find(match)',
    suggestion: '',
    ...over,
  });
  const run = (over, options) =>
    normalizeComments([raw(over)], {
      path: 'a.js',
      addedLines: [4],
      limit: 3,
      addedCode,
      ...options,
    });

  it('keeps a finding that quotes the added code, even with the prompt prefix or new spacing', () => {
    expect(run({}).comments).toHaveLength(1);
    expect(run({ evidence: '4 | +const user=users.find(match);' }).comments).toHaveLength(1);
  });

  it('drops a finding about code that is not there, or with no real quote', () => {
    expect(run({ evidence: 'await db.save()' }).comments).toEqual([]);
    expect(run({ evidence: '' }).comments).toEqual([]);
    expect(run({ evidence: ';' }).comments).toEqual([]);
  });

  it('never stores the quoted code with the comment', () => {
    expect(run({}).comments[0]).not.toHaveProperty('evidence');
  });

  it('caps a hedged finding at medium confidence, so a stricter filter drops it', () => {
    const hedged = { message: 'If users is undefined this will throw.' };
    expect(run(hedged).comments[0].confidence).toBe('medium');
    expect(run(hedged, { minConfidence: 'high' })).toMatchObject({ comments: [], unsure: 1 });
  });
});

describe('rejected findings', () => {
  it('says why each discarded finding was discarded', () => {
    const raw = (line, over) => ({
      line,
      severity: 'info',
      category: 'bug',
      confidence: 'high',
      message: `finding ${line}`,
      evidence: 'const a',
      suggestion: '',
      ...over,
    });
    const { rejected } = normalizeComments(
      [
        raw(1),
        raw(2, { severity: 'critical' }),
        raw(9),
        raw(1, { message: 'other', evidence: 'nowhere' }),
        raw(2, { message: 'guess', confidence: 'low' }),
      ],
      {
        path: 'a.js',
        addedLines: [1, 2],
        limit: 1,
        minConfidence: 'medium',
        addedCode: new Map([
          [1, 'const a = 1;'],
          [2, 'const b = 2;'],
        ]),
      },
    );
    expect(rejected.map((r) => r.reason)).toEqual([
      'not_an_added_line',
      'evidence_not_found',
      'low_confidence',
      'over_the_limit',
    ]);
  });
});
