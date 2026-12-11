// Display helpers for visitor data on the admin page.

const number = new Intl.NumberFormat('en');

/** 128400 -> "128,400"; missing -> "0". */
export const formatNumber = (n) => number.format(n ?? 0);

/** "IN" -> 🇮🇳 (regional indicator letters). Empty for anything that is not two letters. */
export function flagOf(code) {
  if (typeof code !== 'string' || !/^[A-Za-z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1a5 + c.charCodeAt(0)));
}

/** "Bengaluru, KA, IN", or "Unknown" when the proxy did not say. */
export const placeOf = (v) =>
  [v.city, v.region, v.country].filter(Boolean).join(', ') || 'Unknown location';

/** The GitHub login when signed in, else the short anonymous visitor id. */
export const whoOf = (v) => (v.login ? `@${v.login}` : (v.visitorId ?? 'anonymous'));
