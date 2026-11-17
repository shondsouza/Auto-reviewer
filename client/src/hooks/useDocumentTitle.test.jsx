import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDocumentTitle } from './useDocumentTitle.js';

describe('useDocumentTitle', () => {
  it('sets "Page · AutoReviewer" and updates when the page changes', () => {
    const { rerender } = renderHook(({ page }) => useDocumentTitle(page), {
      initialProps: { page: 'Fix cache bug' },
    });
    expect(document.title).toBe('Fix cache bug · AutoReviewer');
    rerender({ page: 'Other PR' });
    expect(document.title).toBe('Other PR · AutoReviewer');
  });

  it('uses the site title when no page name is given', () => {
    renderHook(() => useDocumentTitle());
    expect(document.title).toBe('AutoReviewer · AI code review for GitHub pull requests');
  });
});
