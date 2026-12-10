import { createHash } from 'node:crypto';
import { getVisitSalt, recordVisit } from '../store/index.js';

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
 * Count one page view and log it. Unique visitors per day are told apart by a hash of their
 * address and browser with a salt that changes daily.
 * @param {{ path: string, referrer?: string, entry?: boolean, ip: string, userAgent?: string,
 *   headers?: object, timezone?: string, screen?: string, language?: string,
 *   login?: string | null, now?: Date }} visit `entry` is true for the first page of a visit,
 *   the only one whose referrer counts.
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
  now = new Date(),
}) {
  if (isBot(userAgent)) return false;
  const salt = await getVisitSalt(now);
  const visitorHash = createHash('sha256')
    .update(`${salt}|${ip}|${userAgent}`)
    .digest('hex')
    .slice(0, 32);
  await recordVisit({
    path: normalizePath(path),
    referrerHost: entry ? referrerHost(referrer) : null,
    visitorHash,
    details: {
      ip: ip ?? null,
      ...locationOf(headers),
      ...parseUserAgent(userAgent),
      timezone,
      screen,
      language,
      login,
    },
    now,
  });
  return true;
}
