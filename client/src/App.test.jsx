import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import App from './App.jsx';
import { mockApi, samplePage, sampleStats } from './test/mockApi.js';

describe('App routing', () => {
  it('shows a not-found page with a way home for unknown URLs', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /back to the dashboard/i })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it('wraps every page in the layout with the app name', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /AutoReviewer/ })).toHaveAttribute('href', '/');
  });

  it('offers a skip link to the main content and a link to the source', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    expect(screen.getByRole('main')).toHaveAttribute('id', 'main');
    expect(screen.getByRole('link', { name: /source on github/i })).toHaveAttribute(
      'href',
      'https://github.com/shondsouza/Auto-reviewer',
    );
  });

  it('sets the tab title for the page', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(document.title).toBe('Page not found · AutoReviewer');
  });

  it('shows a sign-in button and the demo notice to a visitor', async () => {
    mockApi({
      '/api/me': {
        data: {
          authEnabled: true,
          user: null,
          repoCount: 0,
          accessTruncated: false,
          accessDegraded: false,
          demoRepos: [],
        },
      },
    });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText('Demo data.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Sign in with GitHub' }).length).toBeGreaterThan(0);
  });

  it('keeps working, with no sign-in controls, when the account lookup fails', async () => {
    mockApi({ '/api/me': { status: 500, body: { error: { code: 'INTERNAL_ERROR' } } } });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument(),
    );
  });

  it('serves the privacy page and links to it from the footer', () => {
    mockApi({ '/api/stats': { data: sampleStats() }, '/api/reviews': samplePage([]) });
    render(
      <MemoryRouter initialEntries={['/privacy']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { name: 'Privacy', level: 1 })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'What is stored' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Privacy' })[0]).toHaveAttribute('href', '/privacy');
  });
});
