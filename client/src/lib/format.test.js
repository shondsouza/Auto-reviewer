import { describe, expect, it } from 'vitest';
import {
  SKIP_LABELS,
  describeFailure,
  describeFileFailure,
  formatDay,
  formatDuration,
  formatTimeSpent,
  isGithubUrl,
  shortSha,
} from './format.js';

describe('formatDuration', () => {
  it.each([
    [8450, '8.5 s'],
    [540, '0.5 s'],
    [1000, '1.0 s'],
    [0, '-'],
    [-5, '-'],
    [undefined, '-'],
  ])('%s ms -> %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text);
  });
});

describe('formatDay', () => {
  it('formats a UTC day without shifting it into the viewer time zone', () => {
    expect(formatDay('2026-11-16')).toBe('Nov 16');
    expect(formatDay('2026-01-01')).toBe('Jan 1');
  });
});

describe('shortSha', () => {
  it('keeps the first seven characters', () => {
    expect(shortSha('0123456789abcdef')).toBe('0123456');
  });
});

describe('SKIP_LABELS', () => {
  it('has a plain-words label for every skip reason the server records', () => {
    // Mirrors SKIP_RULES in server/src/reviewer/filter.js plus the per-PR file limit.
    const serverReasons = [
      'deleted',
      'lock_file',
      'build_output',
      'minified',
      'binary',
      'renamed',
      'no_patch',
      'too_large',
      'file_limit',
    ];
    for (const reason of serverReasons) expect(SKIP_LABELS[reason]).toEqual(expect.any(String));
  });
});

describe('describeFileFailure', () => {
  it.each([
    ['time_budget_exceeded', /ran out of time/],
    ['invalid_output', /unusable answer/],
    ['daily_limit_reached', /daily review limit/],
    ['usage_unavailable', /daily usage check was unavailable/],
    ['all_providers_failed', /providers failed/],
    // Stored codes carry the providers' messages after a colon.
    ['all_providers_failed: groq request failed (HTTP 503)', /^the AI providers failed$/],
    [
      'private_repo_provider_failed: groq request failed (HTTP 503)',
      /providers approved for private code failed/,
    ],
    [undefined, /providers failed/],
  ])('%s', (code, wording) => {
    expect(describeFileFailure(code)).toMatch(wording);
  });

  it('blames only provider failures on the AI providers', () => {
    for (const code of ['daily_limit_reached', 'usage_unavailable', 'time_budget_exceeded'])
      expect(describeFileFailure(code)).not.toMatch(/AI providers/);
  });
});

describe('SKIP_LABELS wording', () => {
  it('does not call a renamed file a diff too large', () => {
    expect(SKIP_LABELS.renamed).toMatch(/renamed/i);
    expect(SKIP_LABELS.renamed).not.toMatch(/too large/i);
  });
});

describe('describeFailure', () => {
  it.each([
    [null, 'The review did not complete.'],
    [undefined, 'The review did not complete.'],
    ['all_files_failed', /No file could be reviewed/],
    // It cannot know the cause: the files may have failed for different reasons.
    ['all_files_failed', /^(?!.*AI providers).*$/],
    ['daily_limit_reached', /daily review limit/],
    ['database_unavailable', /database was unavailable/],
    ['superseded', /newer commit was pushed/],
    ['superseded', /^(?!.*unexpected error).*$/],
    ['interrupted', /server restarted/],
    ['interrupted', /^(?!.*unexpected error).*$/],
    ['github_error_404', 'GitHub returned an error (HTTP 404).'],
    ['github_error_502', 'GitHub returned an error (HTTP 502).'],
    ['unexpected_error', /unexpected error/],
    ['something_new', /unexpected error/],
  ])('%s', (code, wording) => {
    if (wording instanceof RegExp) expect(describeFailure(code)).toMatch(wording);
    else expect(describeFailure(code)).toBe(wording);
  });
});

describe('isGithubUrl', () => {
  it.each([
    ['https://github.com/acme/app/pull/1', true],
    ['https://github.com.evil.example/x', false],
    ['http://github.com/acme/app', false],
    ['javascript:alert(1)', false],
    ['https://example.com/?u=https://github.com/', false],
    [null, false],
    [undefined, false],
    [42, false],
  ])('%s -> %s', (url, ok) => {
    expect(isGithubUrl(url)).toBe(ok);
  });
});

describe('formatTimeSpent', () => {
  it.each([
    [0, '0s'],
    [undefined, '0s'],
    [45_900, '45s'],
    [95_000, '1m 35s'],
    [3_700_000, '1h 1m'],
  ])('%s ms -> %s', (ms, text) => {
    expect(formatTimeSpent(ms)).toBe(text);
  });
});
