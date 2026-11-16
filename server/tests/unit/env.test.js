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
