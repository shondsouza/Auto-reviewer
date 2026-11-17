import { useEffect } from 'react';

const SUFFIX = 'AutoReviewer';

/**
 * Set the browser tab / history title for the current page ("Page · AutoReviewer").
 * Pass nothing to get the default site title.
 * @param {string} [page]
 */
export function useDocumentTitle(page) {
  useEffect(() => {
    document.title = page
      ? `${page} · ${SUFFIX}`
      : `${SUFFIX} · AI code review for GitHub pull requests`;
  }, [page]);
}
