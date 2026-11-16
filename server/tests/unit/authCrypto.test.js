import { describe, expect, it } from 'vitest';
import {
  decryptToken,
  encryptToken,
  hashSessionId,
  isSessionIdShape,
  newSessionId,
  parseCookies,
  safeEqual,
  safeReturnTo,
  sign,
  unsign,
} from '../../src/auth/crypto.js';

const SECRET = 'a-test-secret-that-is-long-enough-0123456789';

describe('session ids', () => {
  it('are 256 random bits, unique, and stored only as a hash', () => {
    const a = newSessionId();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSessionId()).not.toBe(a);
    expect(hashSessionId(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashSessionId(a)).not.toContain(a);
  });

  it('are shape-checked before the database is touched', () => {
    expect(isSessionIdShape(newSessionId())).toBe(true);
    for (const bad of [
      undefined,
      '',
      'short',
      'x'.repeat(44),
      `${'a'.repeat(42)}!`,
      { $ne: 1 },
      42,
    ]) {
      expect(isSessionIdShape(bad)).toBe(false);
    }
  });
});

describe('token encryption', () => {
  it('round-trips, and never stores the token in clear', () => {
    const stored = encryptToken('gho_secret_token', SECRET);
    expect(stored).not.toContain('gho_secret_token');
    expect(decryptToken(stored, SECRET)).toBe('gho_secret_token');
  });

  it('uses a fresh IV each time', () => {
    expect(encryptToken('t', SECRET)).not.toBe(encryptToken('t', SECRET));
  });

  it('refuses a tampered value and a different secret', () => {
    const stored = encryptToken('gho_secret_token', SECRET);
    const parts = stored.split('.');
    parts[3] = `${parts[3].slice(0, -2)}AA`;
    expect(() => decryptToken(parts.join('.'), SECRET)).toThrow();
    expect(() => decryptToken(stored, `${SECRET}x`)).toThrow();
    expect(() => decryptToken('garbage', SECRET)).toThrow();
  });
});

describe('signed values', () => {
  it('verify only for the value and secret that produced them', () => {
    const signed = sign('state|dmFsdWU', SECRET);
    expect(unsign(signed, SECRET)).toBe('state|dmFsdWU');
    expect(unsign(signed, `${SECRET}x`)).toBeNull();
    expect(unsign(signed.replace('state', 'STATE'), SECRET)).toBeNull();
    expect(unsign('no-signature', SECRET)).toBeNull();
    expect(unsign(undefined, SECRET)).toBeNull();
    expect(unsign('.sig-only', SECRET)).toBeNull();
  });
});

describe('safeEqual', () => {
  it('compares in constant time and treats different lengths as unequal', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abd')).toBe(false);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});

describe('safeReturnTo (open-redirect defence)', () => {
  it.each(['/', '/reviews/abc', '/reviews/abc?x=1#top', '/?page=2'])(
    'keeps the same-site path %s',
    (p) => {
      expect(safeReturnTo(p)).toBe(p);
    },
  );

  it.each([
    '//evil.example',
    '//evil.example/path',
    '/\\evil.example',
    'https://evil.example',
    'http://evil.example/x',
    'javascript:alert(1)',
    'evil.example',
    '',
    ' /reviews',
    '/ok\r\nSet-Cookie: x=1',
    '/ok\u0000',
    `/${'a'.repeat(400)}`,
    undefined,
    null,
    ['/reviews'],
    { toString: () => '/reviews' },
  ])('replaces %j with "/"', (p) => {
    expect(safeReturnTo(p)).toBe('/');
  });
});

describe('parseCookies', () => {
  it('reads name=value pairs, keeps the first of a duplicated name, tolerates junk', () => {
    expect(parseCookies('a=1; b=hello%20world; a=2; =x; novalue')).toEqual({
      a: '1',
      b: 'hello world',
    });
    expect(parseCookies(undefined)).toEqual({});
    expect(parseCookies('bad=%E0%A4%A')).toEqual({ bad: '%E0%A4%A' });
  });
});
