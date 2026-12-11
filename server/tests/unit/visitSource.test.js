import { describe, expect, it } from 'vitest';
import { classifySource } from '../../src/services/visitSource.js';

describe('classifySource', () => {
  it.each([
    ['google.com', 'Search', 'Google'],
    ['google.co.in', 'Search', 'Google'],
    ['gemini.google.com', 'AI', 'Gemini'],
    ['chatgpt.com', 'AI', 'ChatGPT'],
    ['search.brave.com', 'Search', 'Brave Search'],
    ['github.com', 'GitHub', 'GitHub'],
    ['t.co', 'Social', 'X'],
    ['linkedin.com', 'Social', 'LinkedIn'],
    ['news.ycombinator.com', 'Social', 'Hacker News'],
    ['l.facebook.com', 'Social', 'Facebook'],
    ['someblog.example', 'Link', 'someblog.example'],
  ])('%s -> %s · %s', (host, source, sourceName) => {
    expect(classifySource({ referrerHost: host })).toEqual({ source, sourceName });
  });

  it('is Direct with no referrer and no campaign tags', () => {
    expect(classifySource({ referrerHost: '(direct)' })).toEqual({
      source: 'Direct',
      sourceName: null,
    });
    expect(classifySource({ referrerHost: null, utm: null })).toEqual({
      source: 'Direct',
      sourceName: null,
    });
  });

  it('uses the campaign source when there is no referrer', () => {
    expect(classifySource({ referrerHost: '(direct)', utm: { source: 'linkedin' } })).toEqual({
      source: 'Social',
      sourceName: 'LinkedIn',
    });
    expect(classifySource({ referrerHost: null, utm: { source: 'newsletter' } })).toEqual({
      source: 'Campaign',
      sourceName: 'newsletter',
    });
  });

  it('prefers the real referrer over a campaign tag', () => {
    expect(classifySource({ referrerHost: 'reddit.com', utm: { source: 'x' } })).toEqual({
      source: 'Social',
      sourceName: 'Reddit',
    });
  });
});
