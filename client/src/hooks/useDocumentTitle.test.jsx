import { renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDocumentTitle } from './useDocumentTitle.js';

describe('useDocumentTitle', () => {
  it('sets "Page · pr-sentinel" and updates when the page changes', () => {
    const { rerender } = renderHook(({ page }) => useDocumentTitle(page), {
      initialProps: { page: 'Fix cache bug' },
    });
    expect(document.title).toBe('Fix cache bug · pr-sentinel');
    rerender({ page: 'Other PR' });
    expect(document.title).toBe('Other PR · pr-sentinel');
  });

  it('uses the site title when no page name is given', () => {
    renderHook(() => useDocumentTitle());
    expect(document.title).toBe('pr-sentinel · AI pull request reviews');
  });
});
