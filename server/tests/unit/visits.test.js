import { describe, expect, it } from 'vitest';
import {
  isBot,
  locationOf,
  maskIp,
  normalizePath,
  optedOut,
  parseUserAgent,
  referrerHost,
} from '../../src/services/visits.js';

const UA = {
  chromeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  edgeWin:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
  safariIphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  firefoxMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.5; rv:132.0) Gecko/20100101 Firefox/132.0',
  chromeAndroid:
    'Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidTablet:
    'Mozilla/5.0 (Linux; Android 13; SM-X200) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  firefoxLinux: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
};

describe('parseUserAgent', () => {
  it.each([
    ['chromeWin', 'Chrome 131', 'Windows', 'Desktop'],
    ['edgeWin', 'Edge 131', 'Windows', 'Desktop'],
    ['safariIphone', 'Safari 17', 'iOS 17.5', 'Mobile'],
    ['firefoxMac', 'Firefox 132', 'macOS', 'Desktop'],
    ['chromeAndroid', 'Chrome 131', 'Android 14', 'Mobile'],
    ['androidTablet', 'Chrome 130', 'Android 13', 'Tablet'],
    ['ipad', 'Safari 16', 'iOS 16.6', 'Tablet'],
    ['firefoxLinux', 'Firefox 133', 'Linux', 'Desktop'],
  ])('%s → %s on %s (%s)', (key, browser, os, device) => {
    expect(parseUserAgent(UA[key])).toEqual({ browser, os, device });
  });

  it('falls back to "Other" for an unknown agent', () => {
    expect(parseUserAgent('something')).toEqual({
      browser: 'Other',
      os: 'Other',
      device: 'Desktop',
    });
  });
});

describe('visit helpers', () => {
  it('keeps known routes and hides review ids and anything else typed', () => {
    expect(normalizePath('/')).toBe('/');
    expect(normalizePath('/demo/')).toBe('/demo');
    expect(normalizePath(`/reviews/${'a'.repeat(24)}`)).toBe('/reviews/:id');
    expect(normalizePath('/secret?token=1')).toBe('(other)');
  });

  it('keeps only the referring host', () => {
    expect(referrerHost(undefined)).toBe('(direct)');
    expect(referrerHost('https://www.Google.com/search?q=x')).toBe('google.com');
    expect(referrerHost('javascript:alert(1)')).toBeNull();
    expect(referrerHost('not a url')).toBeNull();
  });

  it('treats crawlers, headless browsers and a missing agent as bots', () => {
    expect(isBot('Googlebot/2.1')).toBe(true);
    expect(isBot('Mozilla/5.0 HeadlessChrome/131.0')).toBe(true);
    expect(isBot(undefined)).toBe(true);
    expect(isBot(UA.chromeWin)).toBe(false);
  });

  it('reads location from the proxy headers, decoding the city', () => {
    expect(
      locationOf({
        'x-vercel-ip-country': 'IN',
        'x-vercel-ip-country-region': 'KA',
        'x-vercel-ip-city': 'Bengaluru%20Urban',
      }),
    ).toEqual({ country: 'IN', region: 'KA', city: 'Bengaluru Urban' });
    expect(locationOf({ 'cf-ipcountry': 'DE' })).toEqual({
      country: 'DE',
      region: null,
      city: null,
    });
    expect(locationOf({})).toEqual({ country: null, region: null, city: null });
  });

  it('keeps only the network part of an address', () => {
    expect(maskIp('203.0.113.7')).toBe('203.0.113.0');
    expect(maskIp('::ffff:203.0.113.7')).toBe('203.0.113.0');
    expect(maskIp('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3::');
    expect(maskIp('2001:0db8:0:1::5')).toBe('2001:db8::');
    expect(maskIp('::1')).toBe('::');
    expect(maskIp('not an address')).toBeNull();
    expect(maskIp(undefined)).toBeNull();
  });

  it('honours Global Privacy Control and Do Not Track', () => {
    expect(optedOut({ 'sec-gpc': '1' })).toBe(true);
    expect(optedOut({ dnt: '1' })).toBe(true);
    expect(optedOut({ dnt: '0' })).toBe(false);
    expect(optedOut({})).toBe(false);
  });
});
