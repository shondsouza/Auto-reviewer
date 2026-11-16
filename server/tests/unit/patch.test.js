import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parsePatch } from '../../src/github/patch.js';

describe('parsePatch', () => {
  it('returns nothing for empty, null or undefined patches', () => {
    for (const patch of ['', null, undefined]) {
      expect(parsePatch(patch)).toEqual({ lines: [], addedLines: [] });
    }
  });

  it('numbers lines on both sides across multiple hunks', () => {
    const patch = readFileSync(
      new URL('../fixtures/patches/multi-hunk.diff', import.meta.url),
      'utf8',
    );
    const { lines, addedLines } = parsePatch(patch);

    expect(lines[0]).toEqual({
      type: 'context',
      oldLine: 1,
      newLine: 1,
      content: "import express from 'express';",
    });
    expect(lines[1]).toEqual({
      type: 'add',
      oldLine: null,
      newLine: 2,
      content: "import db from './db.js';",
    });
    // hunk 1: old 1-4 / new 1-5, so the deleted listen() was old line 4
    const deleted = lines.find((l) => l.type === 'del');
    expect(deleted).toMatchObject({ oldLine: 4, newLine: null, content: 'app.listen(3000);' });
    // hunk 2 restarts numbering at the new start line, 21
    expect(addedLines).toEqual([2, 5, 22, 23]);
  });

  it('does not count deleted lines when numbering the new file', () => {
    const { lines, addedLines } = parsePatch('@@ -5,3 +5,2 @@\n a\n-b\n+c\n d');
    expect(lines.map((l) => [l.type, l.oldLine, l.newLine])).toEqual([
      ['context', 5, 5],
      ['del', 6, null],
      ['add', null, 6],
      ['context', 7, 7],
    ]);
    expect(addedLines).toEqual([6]);
  });

  it('handles hunk headers without counts (single-line hunks)', () => {
    const { addedLines } = parsePatch('@@ -0,0 +1 @@\n+only line');
    expect(addedLines).toEqual([1]);
  });

  it('ignores the "No newline at end of file" marker', () => {
    const { lines, addedLines } = parsePatch(
      '@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new\n\\ No newline at end of file',
    );
    expect(lines).toHaveLength(2);
    expect(addedLines).toEqual([1]);
  });

  it('treats content that looks like diff syntax as content once inside a hunk', () => {
    const { lines } = parsePatch('@@ -1,1 +1,2 @@\n+++ not a header\n---- also content');
    expect(lines.map((l) => l.type)).toEqual(['add', 'del']);
    expect(lines[0].content).toBe('++ not a header');
  });

  it('treats an empty row as a blank context line and ignores a trailing newline', () => {
    const { lines } = parsePatch('@@ -1,3 +1,3 @@\n a\n\n+b\n');
    expect(lines.map((l) => l.type)).toEqual(['context', 'context', 'add']);
    expect(lines[2].newLine).toBe(3);
  });

  it('handles a brand new file', () => {
    const { addedLines } = parsePatch('@@ -0,0 +1,3 @@\n+a\n+b\n+c');
    expect(addedLines).toEqual([1, 2, 3]);
  });
});
