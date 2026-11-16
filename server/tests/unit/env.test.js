import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const valid = {
  CLIENT_ORIGIN: 'http://localhost:5173',
  MONGODB_URI: 'mongodb://localhost:27017/x',
  GITHUB_APP_ID: '1',
  GITHUB_PRIVATE_KEY: 'line1\\nline2',
  GITHUB_WEBHOOK_SECRET: 'shh',
  GROQ_API_KEY: 'gsk_x',
  GROQ_MODEL: 'm1',
  GEMINI_API_KEY: 'g_x',
  GEMINI_MODEL: 'm2',
};

describe('parseEnv', () => {
  it('accepts a valid environment and applies defaults', () => {
    const env = parseEnv(valid);
    expect(env.PORT).toBe(3000);
    expect(env.MAX_COMMENTS_PER_PR).toBe(5);
    expect(env.GROQ_BASE_URL).toBe('https://api.groq.com/openai/v1');
    expect(env.WEBHOOK_PROXY_URL).toBeUndefined();
  });

  it('coerces numeric strings', () => {
    expect(parseEnv({ ...valid, PORT: '8080' }).PORT).toBe(8080);
  });

  it('turns escaped \\n in the private key into real newlines', () => {
    expect(parseEnv(valid).GITHUB_PRIVATE_KEY).toBe('line1\nline2');
  });

  it('treats blank values as unset', () => {
    expect(parseEnv({ ...valid, WEBHOOK_PROXY_URL: '' }).WEBHOOK_PROXY_URL).toBeUndefined();
  });

  it('names every missing variable', () => {
    const { GROQ_MODEL: _a, GEMINI_MODEL: _b, ...incomplete } = valid;
    expect(() => parseEnv(incomplete)).toThrow(/GROQ_MODEL[\s\S]*GEMINI_MODEL/);
  });

  it('rejects invalid values', () => {
    expect(() => parseEnv({ ...valid, PORT: '-1' })).toThrow(/PORT/);
    expect(() => parseEnv({ ...valid, CLIENT_ORIGIN: 'not a url' })).toThrow(/CLIENT_ORIGIN/);
  });

  it('never prints secret values in the error message', () => {
    expect(() => parseEnv({ ...valid, PORT: 'abc', GROQ_API_KEY: 'super-secret-value' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('super-secret-value') }),
    );
  });

  it('returns a frozen object', () => {
    expect(Object.isFrozen(parseEnv(valid))).toBe(true);
  });
});

describe('login settings', () => {
  it('are optional: a deploy without them must still start (login is just off)', () => {
    const env = parseEnv(valid);
    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
    expect(env.SESSION_SECRET).toBeUndefined();
    expect(env.PUBLIC_DEMO_REPOS).toEqual([]);
    expect(env.TRUST_PROXY_HOPS).toBe(1);
  });

  it('requires a session secret of at least 32 characters when one is given', () => {
    expect(() => parseEnv({ ...valid, SESSION_SECRET: 'too-short' })).toThrow(/SESSION_SECRET/);
    expect(parseEnv({ ...valid, SESSION_SECRET: 'x'.repeat(32) }).SESSION_SECRET).toHaveLength(32);
  });

  it('never prints the session secret or client secret in an error', () => {
    expect(() => parseEnv({ ...valid, SESSION_SECRET: 'short-secret-value', PORT: 'x' })).toThrow(
      expect.objectContaining({ message: expect.not.stringContaining('short-secret-value') }),
    );
  });

  it('splits the demo repositories on commas and trims blanks', () => {
    expect(parseEnv({ ...valid, PUBLIC_DEMO_REPOS: ' a/b , c/d ,, ' }).PUBLIC_DEMO_REPOS).toEqual([
      'a/b',
      'c/d',
    ]);
    expect(parseEnv({ ...valid, PUBLIC_DEMO_REPOS: '' }).PUBLIC_DEMO_REPOS).toEqual([]);
  });

  it('bounds the proxy hop count to a positive integer', () => {
    expect(parseEnv({ ...valid, TRUST_PROXY_HOPS: '2' }).TRUST_PROXY_HOPS).toBe(2);
    expect(() => parseEnv({ ...valid, TRUST_PROXY_HOPS: '0' })).toThrow(/TRUST_PROXY_HOPS/);
  });
});
