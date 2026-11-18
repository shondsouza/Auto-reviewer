// Page-view beacon. One small POST per route change, fire-and-forget: it never shows an error
// and never delays the page. The server ignores admins and bots.

let lastPath = null;
let sentEntry = false;

/** Forget what was sent (tests start each case as a fresh page load). */
export function resetVisits() {
  lastPath = null;
  sentEntry = false;
}

function safe(read) {
  try {
    return read() || undefined;
  } catch {
    return undefined;
  }
}

/** The referrer, only when it is another site (a reload or in-site link is not an entry). */
function externalReferrer() {
  const ref = safe(() => document.referrer);
  if (!ref) return { entry: true, referrer: undefined };
  const sameSite = safe(() => new URL(ref).origin === window.location.origin);
  return sameSite ? { entry: false, referrer: undefined } : { entry: true, referrer: ref };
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
    timezone: safe(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    screen: safe(() => `${window.screen.width}x${window.screen.height}`),
    language: safe(() => navigator.language),
  };
  if (!sentEntry) {
    sentEntry = true;
    Object.assign(body, externalReferrer());
  }

  try {
    fetch(new URL('/api/visit', window.location.origin), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Counting a visit is never worth breaking the page.
  }
}
