// Page-view beacon. One small POST per route change, fire-and-forget: it never shows an error
// and never delays the page. The server ignores admins and bots.
//
// A "visit" is this browser tab from its first page until it closes or sits idle for 30
// minutes. Its random id lives in sessionStorage (one per tab, gone when the tab closes; it is
// not a cookie and identifies nothing outside this site). While the tab is visible the page
// checks in once a minute with the time it has been visible, which is how the operator sees
// who is online now and how long a visit lasted.

const VISIT_KEY = 'ar_visit';
const VISIT_IDLE_MS = 30 * 60 * 1000;
const PING_MS = 60 * 1000;
const UTM = ['source', 'medium', 'campaign', 'term', 'content'];

let lastPath = null;
let sentEntry = false;
let memoryVisit = null; // when sessionStorage is blocked
let activity = null;

function safe(read) {
  try {
    return read() || undefined;
  } catch {
    return undefined;
  }
}

function newId() {
  const uuid = safe(() => crypto.randomUUID());
  if (uuid) return uuid.replace(/-/g, '');
  return Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
}

/** This tab's visit id, started again after 30 idle minutes; every call marks it as active. */
function visitId(now = Date.now()) {
  let v = safe(() => JSON.parse(sessionStorage.getItem(VISIT_KEY))) ?? memoryVisit;
  if (!v || typeof v.id !== 'string' || !(now - v.at < VISIT_IDLE_MS)) {
    v = { id: newId(), at: now };
    if (activity) activity.visibleMs = 0; // a new visit starts its clock again
  }
  v.at = now;
  memoryVisit = v;
  safe(() => sessionStorage.setItem(VISIT_KEY, JSON.stringify(v)));
  return v.id;
}

/** Forget what was sent (tests start each case as a fresh page load). */
export function resetVisits() {
  lastPath = null;
  sentEntry = false;
  memoryVisit = null;
  safe(() => sessionStorage.removeItem(VISIT_KEY));
  if (activity) {
    clearInterval(activity.timer);
    document.removeEventListener('visibilitychange', activity.onVisibility);
    window.removeEventListener('pagehide', activity.onHide);
    activity = null;
  }
}

/** The referrer, only when it is another site (a reload or in-site link is not an entry). */
function externalReferrer() {
  const ref = safe(() => document.referrer);
  if (!ref) return { entry: true, referrer: undefined };
  const sameSite = safe(() => new URL(ref).origin === window.location.origin);
  return sameSite ? { entry: false, referrer: undefined } : { entry: true, referrer: ref };
}

/** utm_source, utm_medium, ... from the address the visitor arrived at, if any. */
function campaignTags() {
  const params = safe(() => new URLSearchParams(window.location.search));
  if (!params) return undefined;
  const tags = {};
  for (const name of UTM) {
    const value = params.get(`utm_${name}`)?.trim().slice(0, 100);
    if (value) tags[name] = value;
  }
  return Object.keys(tags).length ? tags : undefined;
}

function post(path, body) {
  try {
    fetch(new URL(path, window.location.origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Counting a visit is never worth breaking the page.
  }
}

const isVisible = () => safe(() => document.visibilityState) !== 'hidden';

/** Time visible so far, including the stretch running now. */
function visibleMs(now = Date.now()) {
  return activity.visibleMs + (activity.since === null ? 0 : now - activity.since);
}

function ping() {
  if (!activity || lastPath === null) return;
  post('/api/visit/ping', { visit: visitId(), activeMs: Math.round(visibleMs()) });
}

/** Start counting visible time and checking in. Once per page load. */
function startActivity() {
  if (activity) return;
  activity = { visibleMs: 0, since: isVisible() ? Date.now() : null };
  activity.onVisibility = () => {
    const now = Date.now();
    if (isVisible()) {
      if (activity.since === null) activity.since = now;
    } else if (activity.since !== null) {
      activity.visibleMs += now - activity.since;
      activity.since = null;
      ping(); // the visitor switched away: report the time so far
    }
  };
  activity.onHide = () => {
    activity.onVisibility();
    ping();
  };
  activity.timer = setInterval(() => {
    if (isVisible()) ping();
  }, PING_MS);
  document.addEventListener('visibilitychange', activity.onVisibility);
  window.addEventListener('pagehide', activity.onHide);
}

/**
 * Report one page view. Repeat calls for the same path (React StrictMode runs effects twice)
 * are ignored, as are the admin pages and automated browsers.
 * @param {string} path location.pathname
 */
export function sendVisit(path) {
  if (path === lastPath || path.startsWith('/admin')) return;
  if (safe(() => navigator.webdriver)) return;
  lastPath = path;

  const body = {
    path,
    visit: visitId(),
    timezone: safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    screen: safe(() => `${window.screen.width}x${window.screen.height}`),
    language: safe(() => navigator.language),
  };
  if (!sentEntry) {
    sentEntry = true;
    Object.assign(body, externalReferrer(), { utm: campaignTags() });
  }
  post('/api/visit', body);
  startActivity();
}
