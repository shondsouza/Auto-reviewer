import { describe, expect, it } from 'vitest';
import { filterFiles } from '../../src/reviewer/filter.js';

const file = (path, overrides = {}) => ({
  path,
  status: 'modified',
  additions: 1,
  deletions: 0,
  patch: '@@ -1 +1 @@\n+x',
  lines: [],
  addedLines: [],
  ...overrides,
});

const skippedReason = (f, options) => filterFiles([f], options).skipped[0]?.reason;

describe('filterFiles', () => {
  it('keeps ordinary source files', () => {
    const { reviewable, skipped } = filterFiles([file('src/app.js'), file('README.md')]);
    expect(reviewable.map((f) => f.path)).toEqual(['src/app.js', 'README.md']);
    expect(skipped).toEqual([]);
  });

  it.each([
    'package-lock.json',
    'client/yarn.lock',
    'pnpm-lock.yaml',
    'Cargo.lock',
    'go.sum',
    'some/dir/custom.lock',
  ])('skips lock file %s', (path) => {
    expect(skippedReason(file(path))).toBe('lock_file');
  });

  it.each([
    'dist/bundle.js',
    'build/index.js',
    'client/dist/a.js',
    'node_modules/x/index.js',
    'coverage/lcov.info',
  ])('skips build output %s', (path) => {
    expect(skippedReason(file(path))).toBe('build_output');
  });

  it('does not treat similarly named paths as build output', () => {
    expect(skippedReason(file('src/distance.js'))).toBeUndefined();
    expect(skippedReason(file('src/rebuild/run.js'))).toBeUndefined();
  });

  it.each(['app.min.js', 'styles.min.css', 'app.js.map'])('skips minified file %s', (path) => {
    expect(skippedReason(file(path))).toBe('minified');
  });

  it.each(['logo.PNG', 'photo.jpg', 'icon.svg', 'doc.pdf', 'font.woff2', 'archive.zip'])(
    'skips binary or image file %s',
    (path) => {
      expect(skippedReason(file(path))).toBe('binary');
    },
  );

  it('skips deleted files', () => {
    expect(skippedReason(file('src/old.js', { status: 'removed' }))).toBe('deleted');
  });

  it('skips files without a patch', () => {
    expect(skippedReason(file('src/huge.js', { patch: null }))).toBe('no_patch');
  });

  it('skips a pure rename (no patch, no changes) as renamed, not as a diff too large', () => {
    const renamed = { status: 'renamed', additions: 0, deletions: 0, patch: null };
    expect(skippedReason(file('src/new.js', renamed))).toBe('renamed');
  });

  it('still reports a renamed file with changes but no patch as no_patch', () => {
    const big = { status: 'renamed', additions: 4000, deletions: 10, patch: null };
    expect(skippedReason(file('src/new.js', big))).toBe('no_patch');
  });

  it('reviews a renamed file that has a patch', () => {
    expect(skippedReason(file('src/new.js', { status: 'renamed' }))).toBeUndefined();
  });

  it('skips files whose patch exceeds maxDiffChars, but not exactly at the limit', () => {
    const patch = 'x'.repeat(100);
    expect(skippedReason(file('a.js', { patch }), { maxDiffChars: 99 })).toBe('too_large');
    expect(skippedReason(file('a.js', { patch }), { maxDiffChars: 100 })).toBeUndefined();
  });

  it('defaults maxDiffChars to the configured value', () => {
    const big = file('a.js', { patch: 'x'.repeat(6001) });
    expect(skippedReason(big)).toBe('too_large');
  });

  it('applies the first matching rule only', () => {
    expect(skippedReason(file('dist/logo.png'))).toBe('build_output');
  });

  it('skips files beyond maxFiles in order, with reason file_limit', () => {
    const files = ['a.js', 'b.js', 'c.js', 'd.js'].map((p) => file(p));
    const { reviewable, skipped } = filterFiles(files, { maxFiles: 2 });
    expect(reviewable.map((f) => f.path)).toEqual(['a.js', 'b.js']);
    expect(skipped).toEqual([
      { path: 'c.js', reason: 'file_limit' },
      { path: 'd.js', reason: 'file_limit' },
    ]);
  });

  it('does not count skipped files towards maxFiles', () => {
    const files = [file('package-lock.json'), file('a.js'), file('b.js')];
    const { reviewable } = filterFiles(files, { maxFiles: 2 });
    expect(reviewable.map((f) => f.path)).toEqual(['a.js', 'b.js']);
  });

  it('handles an empty list', () => {
    expect(filterFiles([])).toEqual({ reviewable: [], skipped: [] });
  });
});
