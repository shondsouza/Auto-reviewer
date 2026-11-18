import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import { resetVisits } from '../api/visits.js';
import { forgetMe } from '../hooks/useMe.js';

// jsdom has no layout engine; Recharts observes element size.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  forgetMe(); // the signed-in cache is per tab; each test is a fresh tab
  resetVisits();
});
