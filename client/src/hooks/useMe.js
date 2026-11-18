import { useCallback } from 'react';
import { fetchMe } from '../api/me.js';
import { useFetch } from './useFetch.js';

/**
 * The last answer this tab got, shared by every page, so moving between pages (or clicking the
 * logo) never forgets that someone is signed in while the fresh lookup runs.
 */
let cached = null;

/**
 * A per-browser hint that the last lookup found a signed-in user. It lets "/" wait for the
 * lookup instead of flashing the logged-out landing page after a full reload. Only a hint:
 * the server's answer always decides, and the hint follows it.
 */
const HINT_KEY = 'autoreviewer:signed-in';

/** True when this browser was signed in the last time it asked. */
export function signedInHint() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return false;
  }
}

function remember(me) {
  cached = me;
  try {
    localStorage.setItem(HINT_KEY, me?.user ? '1' : '0');
  } catch {
    // Storage blocked (private mode, site data off): the hint is only a nicety.
  }
}

/** Forget the signed-in user, e.g. right after signing out. Also used by tests. */
export function forgetMe() {
  cached = null;
  try {
    localStorage.removeItem(HINT_KEY);
  } catch {
    // see remember()
  }
}

/**
 * The signed-in user. Re-checked with the server on every mount; until that answer arrives,
 * the last known answer from this tab is used. `me` is null while nothing is known yet and
 * when the lookup failed (the dashboard then simply shows no sign-in controls).
 */
export function useMe() {
  const fetcher = useCallback(async (signal) => {
    const me = await fetchMe(signal);
    remember(me);
    return me;
  }, []);
  const { data, error, loading } = useFetch(fetcher);
  if (error) return { me: null, loading: false };
  return { me: data ?? cached, loading };
}
