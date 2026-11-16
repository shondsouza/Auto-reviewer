import { useEffect } from 'react';

const SUFFIX = 'pr-sentinel';

/**
 * Set the browser tab / history title for the current page ("Page · pr-sentinel").
 * Pass nothing to get the default site title.
 * @param {string} [page]
 */
export function useDocumentTitle(page) {
  useEffect(() => {
    document.title = page ? `${page} · ${SUFFIX}` : `${SUFFIX} · AI pull request reviews`;
  }, [page]);
}
