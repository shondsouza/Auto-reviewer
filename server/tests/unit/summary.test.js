import { describe, expect, it } from 'vitest';
import { buildSummary } from '../../src/services/summary.js';

const base = {
  reviewed: 3,
  skipped: [],
  failed: [],
  comments: [],
  totalFindings: 0,
  providers: ['groq'],
  headSha: '9fceb02d0ae598e95dc970b74767f19372d61af8',
  durationMs: 8400,
};
const c = (severity) => ({ path: 'a.js', line: 2, severity, category: 'bug', message: 'm' });

describe('buildSummary', () => {
  it('says no significant issues when there are no comments', () => {
    const text = buildSummary(base);
    expect(text).toContain('No significant issues found in the 3 files reviewed');
    expect(text).toContain('Commit `9fceb02` reviewed in 8s with groq');
  });

  it('counts issues by severity and omits zero counts', () => {
    const text = buildSummary({
      ...base,
      comments: [c('critical'), c('warning'), c('warning')],
      totalFindings: 3,
    });
    expect(text).toContain('found 3 issues: 🔴 1 critical · 🟠 2 warning');
    expect(text).not.toContain('info');
  });

  it('says so when the per-PR limit cut some findings', () => {
    const text = buildSummary({ ...base, comments: [c('critical')], totalFindings: 9 });
    expect(text).toContain('found 1 issue (the 1 most severe of 9)');
  });

  it('uses singular wording', () => {
    expect(buildSummary({ ...base, reviewed: 1 })).toContain('the 1 file reviewed');
  });

  it('lists skipped files with human readable reasons', () => {
    const text = buildSummary({
      ...base,
      skipped: [
        { path: 'package-lock.json', reason: 'lock_file' },
        { path: 'logo.png', reason: 'binary' },
      ],
    });
    expect(text).toContain('Skipped 2 files');
    expect(text).toContain('- `package-lock.json`: lock file');
    expect(text).toContain('- `logo.png`: binary or image');
  });

  it('truncates a long skipped list', () => {
    const skipped = Array.from({ length: 14 }, (_, i) => ({
      path: `f${i}.lock`,
      reason: 'lock_file',
    }));
    const text = buildSummary({ ...base, skipped });
    expect(text).toContain('…and 4 more');
    expect(text).not.toContain('f13.lock');
  });

  it('warns about files that could not be reviewed', () => {
    const failed = (n) => Array.from({ length: n }, (_, i) => ({ path: `f${i}.js`, error: 'x' }));
    expect(buildSummary({ ...base, failed: failed(1) })).toContain('1 file could not be reviewed');
    expect(buildSummary({ ...base, failed: failed(2) })).toContain('2 files could not be reviewed');
  });

  it('gives the real reason for each kind of file failure', () => {
    const text = buildSummary({
      ...base,
      failed: [
        { path: 'a.js', error: 'daily_limit_reached' },
        { path: 'b.js', error: 'daily_limit_reached' },
        { path: 'c.js', error: 'usage_unavailable' },
        { path: 'd.js', error: 'all_providers_failed: groq request failed (HTTP 503)' },
        { path: 'e.js', error: 'private_repo_provider_failed: groq request failed (HTTP 503)' },
        { path: 'f.js', error: 'time_budget_exceeded' },
        { path: 'g.js', error: 'invalid_output' },
      ],
    });
    expect(text).toContain('2 files could not be reviewed (the daily review limit was reached)');
    expect(text).toContain('1 file could not be reviewed (the daily usage check was unavailable)');
    expect(text).toContain('1 file could not be reviewed (the AI providers failed)');
    expect(text).toContain(
      '1 file could not be reviewed (the AI providers approved for private code failed)',
    );
    expect(text).toContain('1 file could not be reviewed (the review ran out of time)');
    expect(text).toContain('1 file could not be reviewed (the AI returned an unusable answer)');
    // Provider error details never reach the PR.
    expect(text).not.toContain('HTTP 503');
  });

  it('does not blame the AI providers for files stopped by the daily limit', () => {
    const text = buildSummary({
      ...base,
      failed: [{ path: 'b.js', error: 'daily_limit_reached' }],
    });
    expect(text).not.toContain('AI providers');
    expect(text).not.toContain('ran out of time');
  });

  it('labels a renamed file without changes as renamed, not as too large', () => {
    const text = buildSummary({ ...base, skipped: [{ path: 'src/new.js', reason: 'renamed' }] });
    expect(text).toContain('- `src/new.js`: renamed, no content changes');
    expect(text).not.toContain('too large');
  });

  it('shows every provider that served files, and none when there were none', () => {
    expect(buildSummary({ ...base, providers: ['groq', 'gemini'] })).toContain(
      'with groq + gemini',
    );
    expect(buildSummary({ ...base, providers: [] })).not.toContain(' with ');
  });

  it('never reports 0s for fast reviews', () => {
    expect(buildSummary({ ...base, durationMs: 120 })).toContain('reviewed in 1s');
  });
});
