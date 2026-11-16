import { useCallback } from 'react';
import { fetchMe } from '../api/me.js';
import { useFetch } from './useFetch.js';

/**
 * The signed-in user, loaded once. `me` is null while loading and when the lookup failed
 * (the dashboard then simply shows no sign-in controls instead of breaking).
 */
export function useMe() {
  const fetcher = useCallback((signal) => fetchMe(signal), []);
  const { data, error, loading } = useFetch(fetcher);
  return { me: error ? null : data, loading };
}
