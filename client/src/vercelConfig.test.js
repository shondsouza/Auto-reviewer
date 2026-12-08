import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { describe, expect, it } from 'vitest';

const config = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
const headers = Object.fromEntries(
  config.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]),
);
const directive = (name) =>
  headers['Content-Security-Policy']
    .split(';')
    .map((d) => d.trim().split(/\s+/))
    .find(([n]) => n === name)
    ?.slice(1);

describe('vercel.json security headers', () => {
  it('serves every path with the standard hardening headers', () => {
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['X-Frame-Options']).toBe('DENY');
    expect(headers['Referrer-Policy']).toBeDefined();
    expect(headers['Permissions-Policy']).toContain('camera=()');
  });

  it('limits scripts to the app itself and forbids framing, plugins and base-tag tricks', () => {
    expect(directive('default-src')).toEqual(["'self'"]);
    expect(directive('script-src')).toEqual(["'self'"]);
    expect(directive('object-src')).toEqual(["'none'"]);
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
    expect(directive('base-uri')).toEqual(["'self'"]);
    expect(headers['Content-Security-Policy']).not.toMatch(/unsafe-eval|\*/);
  });

  it('lets the page talk only to its own origin: the API is reached through the rewrites', () => {
    expect(directive('connect-src')).toEqual(["'self'"]);
    expect(directive('form-action')).toEqual(["'self'"]);
  });

  it('allows images only from itself, data URIs, GitHub avatars and the Unsplash CDN', () => {
    expect(directive('img-src')).toEqual([
      "'self'",
      'data:',
      'https://avatars.githubusercontent.com',
      'https://images.unsplash.com',
    ]);
  });

  it('allows no other third-party origin anywhere in the policy', () => {
    const hosts = headers['Content-Security-Policy'].match(/https?:\/\/[^\s;]+/g);
    expect(hosts.sort()).toEqual([
      'https://avatars.githubusercontent.com',
      'https://images.unsplash.com',
    ]);
  });

  it('forwards /api and /auth to the server before the single-page-app fallback', () => {
    const sources = config.rewrites.map((r) => r.source);
    expect(sources).toEqual(['/api/:path*', '/auth/:path*', '/((?!assets/).*)']);
    for (const r of config.rewrites.slice(0, 2)) {
      expect(r.destination).toMatch(
        /^https:\/\/pr-sentinel-server\.onrender\.com\/(api|auth)\/:path\*$/,
      );
    }
  });

  it('keeps the single-page-app rewrite so deep links do not 404', () => {
    expect(config.rewrites).toContainEqual({
      source: '/((?!assets/).*)',
      destination: '/index.html',
    });
  });

  it('lets a missing build asset 404 instead of answering it with index.html', () => {
    // After a deploy an open tab may ask for an old hashed chunk. Served as HTML with a 200, its
    // import fails with a MIME error; a real 404 is clearer and is caught the same way.
    const fallback = new RegExp(`^${config.rewrites.at(-1).source}$`);
    for (const path of ['/assets/Dashboard-deadbeef.js', '/assets/index-0123abcd.css']) {
      expect(fallback.test(path)).toBe(false);
    }
    expect(fallback.test('/assetsy')).toBe(true);
  });

  it('serves /demo, /dashboard and deep links through the single-page-app fallback', () => {
    const fallback = new RegExp(`^${config.rewrites.at(-1).source}$`);
    for (const path of ['/', '/demo', '/dashboard', '/reviews/abc123', '/privacy', '/admin']) {
      expect(config.rewrites.slice(0, 2).some((r) => path.startsWith(r.source.split(':')[0]))).toBe(
        false,
      );
      expect(fallback.test(path)).toBe(true);
    }
  });
});
