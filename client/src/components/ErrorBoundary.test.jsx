import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Privacy from '../pages/Privacy.jsx';
import { mockApi } from '../test/mockApi.js';
import ErrorBoundary from './ErrorBoundary.jsx';
import Layout from './Layout.jsx';

function Broken() {
  throw new Error('render failed');
}

// What the browser does when a deploy has replaced the chunk this tab still asks for.
const StaleChunk = lazy(() =>
  Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
);

const original = window.location;
let reload;
beforeEach(() => {
  reload = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...original, origin: original.origin, reload },
  });
  // React reports every caught error to the console; the failures here are on purpose.
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mockApi({});
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: original });
  vi.restoreAllMocks();
});

describe('ErrorBoundary', () => {
  it('shows a friendly message with a reload button instead of the broken content', async () => {
    render(
      <ErrorBoundary resetKey="/a">
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('This page could not be loaded');
    await userEvent.click(screen.getByRole('button', { name: 'Reload page' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('renders its children when nothing fails, and clears the error when resetKey changes', () => {
    const { rerender } = render(
      <ErrorBoundary resetKey="/a">
        <Broken />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toBeInTheDocument();
    rerender(
      <ErrorBoundary resetKey="/b">
        <p>Fine</p>
      </ErrorBoundary>,
    );
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('Fine')).toBeInTheDocument();
  });

  it('keeps the app frame up when a lazy page fails to load, and recovers on navigation', async () => {
    render(
      <MemoryRouter initialEntries={['/stale']}>
        <Routes>
          <Route element={<Layout />}>
            <Route path="stale" element={<StaleChunk />} />
            <Route path="privacy" element={<Privacy />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('This page could not be loaded');
    expect(screen.getByRole('button', { name: 'Reload page' })).toBeInTheDocument();
    // The header is still there, and its links still work.
    await userEvent.click(screen.getAllByRole('link', { name: 'Privacy' })[0]);
    expect(await screen.findByRole('heading', { name: 'Privacy', level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
