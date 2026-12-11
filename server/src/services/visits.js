import { createHash } from 'node:crypto';
import { getVisitSalt, recordSessionPing, recordSessionView, recordVisit } from '../store/index.js';
import { classifySource } from './visitSource.js';

// Automated clients: search engines, link previews, uptime checks and headless test browsers.
const BOT_UA =
  /bot|crawl|spider|slurp|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python|node-fetch|axios|go-http/i;

const REVIEW_PATH = /^\/reviews\/[0-9a-f]{24}$/i;
const PAGES = new Set(['/', '/dashboard', '/demo', '/privacy']);

/**
 * Collapse a pathname to one of the site's routes, so no review id (or anything a visitor typed
 * into the address bar) is stored. Unknown addresses all count as "(other)".
 * @param {string} path
 */
export function normalizePath(path) {
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path;
  if (PAGES.has(p)) return p;
  if (REVIEW_PATH.test(p)) return '/reviews/:id';
  return '(other)';
}

/**
 * The referring site's host name, "(direct)" when there was none, or null when the value is not
 * a web address. Only the host is kept: never the path or query string.
 * @param {string | undefined} referrer
 */
export function referrerHost(referrer) {
  if (!referrer) return '(direct)';
  try {
    const url = new URL(referrer);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return (
      url.hostname
        .toLowerCase()
        .replace(/^www\./, '')
        .slice(0, 100) || null
    );
  } catch {
    return null;
  }
}

/** True when the user agent looks like a bot or is missing. */
export const isBot = (userAgent) => !userAgent || BOT_UA.test(userAgent);

const major = (ua, re) => ua.match(re)?.[1] ?? '';
const named = (name, version) => (version ? `${name} ${version}` : name);

/**
 * Browser, operating system and device type from a user-agent string. Order matters: Edge and
 * Opera also say "Chrome", and Chrome also says "Safari".
 * @param {string} ua
 * @returns {{ browser: string, os: string, device: 'Mobile' | 'Tablet' | 'Desktop' }}
 */
export function parseUserAgent(ua = '') {
  let browser = 'Other';
  if (/Edg(?:e|A|iOS)?\//.test(ua)) browser = named('Edge', major(ua, /Edg(?:e|A|iOS)?\/(\d+)/));
  else if (/OPR\/|Opera/.test(ua)) browser = named('Opera', major(ua, /OPR\/(\d+)/));
  else if (/SamsungBrowser\//.test(ua))
    browser = named('Samsung Internet', major(ua, /SamsungBrowser\/(\d+)/));
  else if (/Firefox\/|FxiOS\//.test(ua))
    browser = named('Firefox', major(ua, /(?:Firefox|FxiOS)\/(\d+)/));
  else if (/Chrome\/|CriOS\//.test(ua))
    browser = named('Chrome', major(ua, /(?:Chrome|CriOS)\/(\d+)/));
  else if (/Safari\//.test(ua)) browser = named('Safari', major(ua, /Version\/(\d+)/));

  let os = 'Other';
  if (/iPhone|iPad|iPod/.test(ua))
    os = named(
      'iOS',
      ua
        .match(/OS (\d+)[_.](\d+)/)
        ?.slice(1, 3)
        .join('.'),
    );
  else if (/Android/.test(ua)) os = named('Android', major(ua, /Android (\d+(?:\.\d+)?)/));
  else if (/Windows/.test(ua)) os = 'Windows';
  else if (/CrOS/.test(ua)) os = 'ChromeOS';
  else if (/Mac OS X|Macintosh/.test(ua)) os = 'macOS';
  else if (/Linux/.test(ua)) os = 'Linux';

  /** @type {'Mobile' | 'Tablet' | 'Desktop'} */
  let device = 'Desktop';
  if (/iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua))) device = 'Tablet';
  else if (/Mobi|iPhone|iPod|Android/.test(ua)) device = 'Mobile';

  return { browser, os, device };
}

const header = (headers, name, max) => {
  const raw = headers?.[name];
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return decodeURIComponent(raw).slice(0, max);
  } catch {
    return raw.slice(0, max);
  }
};

/**
 * Where the visitor is, from the location headers the hosting proxy adds (Vercel, or Cloudflare
 * for country only). Null for anything the proxy did not say.
 * @param {Record<string, string | string[] | undefined>} headers
 */
export function locationOf(headers) {
  return {
    country: header(headers, 'x-vercel-ip-country', 8) ?? header(headers, 'cf-ipcountry', 8),
    region: header(headers, 'x-vercel-ip-country-region', 16),
    city: header(headers, 'x-vercel-ip-city', 80),
  };
}

/**
 * The visitor's network, not their address: the last part of an IPv4 address is zeroed
 * (203.0.113.7 -> 203.0.113.0) and an IPv6 address keeps only its first 48 bits
 * (2001:db8:85a3:8d3:: -> 2001:db8:85a3::). Enough to tell networks and abuse apart, not to
 * single out a household. Null for anything that is not an address.
 * @param {string | null | undefined} ip
 */
export function maskIp(ip) {
  if (typeof ip !== 'string' || !ip) return null;
  const v4 = ip.replace(/^::ffff:/i, '');
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(v4)) return v4.replace(/\.\d{1,3}$/, '.0');
  if (!ip.includes(':') || !/^[0-9a-f:]+$/i.test(ip)) return null;
  const [head] = ip.split('::');
  const groups = head ? head.split(':') : [];
  const kept = [...groups, '0', '0', '0'].slice(0, 3).map((g) => g.replace(/^0+(?=.)/, ''));
  while (kept.length && kept[kept.length - 1] === '0') kept.pop(); // 2001:db8:0:: -> 2001:db8::
  return `${kept.join(':')}::`;
}

/**
 * True when the browser asks not to be tracked: Global Privacy Control (`Sec-GPC: 1`) or
 * Do Not Track (`DNT: 1`).
 * @param {Record<string, string | string[] | undefined>} headers
 */
export const optedOut = (headers = {}) => headers['sec-gpc'] === '1' || headers.dnt === '1';

/**
 * Count one page view and log it. Unique visitors per day are told apart by a hash of their
 * full address and browser with a salt that changes daily; only the masked address is logged.
 * @param {{ path: string, referrer?: string, entry?: boolean, ip: string, userAgent?: string,
 *   headers?: object, timezone?: string, screen?: string, language?: string,
 *   login?: string | null, visit?: string, utm?: object, now?: Date }} visit `entry` is true for
 *   the first page of a visit, the only one whose referrer and campaign tags count. `visit` is
 *   the id the browser keeps for this visit; with it the view is also added to that visit.
 * @returns {Promise<boolean>} false when the visit was not counted (a bot)
 */
export async function trackVisit({
  path,
  referrer,
  entry,
  ip,
  userAgent,
  headers = {},
  timezone = null,
  screen = null,
  language = null,
  login = null,
  visit,
  utm,
  now = new Date(),
}) {
  if (isBot(userAgent)) return false;
  // A visitor who asked not to be tracked is still counted (anonymous totals), but nothing
  // about them is logged: no address, place, device, timezone, language or login.
  const anonymous = optedOut(headers);
  const salt = await getVisitSalt(now);
  const visitorHash = createHash('sha256')
    .update(`${salt}|${ip}|${userAgent}`)
    .digest('hex')
    .slice(0, 32);
  const route = normalizePath(path);
  const fromHost = entry ? referrerHost(referrer) : null;
  const details = anonymous
    ? {}
    : {
        ip: maskIp(ip),
        ...locationOf(headers),
        ...parseUserAgent(userAgent),
        timezone,
        screen,
        language,
        login,
      };
  await recordVisit({ path: route, referrerHost: fromHost, visitorHash, details, now });
  if (visit && !anonymous) {
    const given = Object.entries((entry && utm) || {}).filter(([, v]) => typeof v === 'string');
    const tags = given.length ? Object.fromEntries(given) : null;
    await recordSessionView({
      id: visit,
      path: route,
      first: {
        ...details,
        visitorId: visitorHash.slice(0, 8),
        referrerHost: fromHost === '(direct)' ? null : fromHost,
        utm: tags,
        ...classifySource({ referrerHost: fromHost, utm: tags }),
      },
      now,
    });
  }
  return true;
}

/**
 * The browser checking in while its tab is visible, so the visit shows as online and its time
 * on the site grows. Ignored for bots; a visitor who opted out has no visit to update.
 * @param {{ visit: string, activeMs: number, userAgent?: string, now?: Date }} ping
 */
export async function pingVisit({ visit, activeMs, userAgent, now = new Date() }) {
  if (isBot(userAgent)) return false;
  return recordSessionPing({ id: visit, activeMs, now });
}
