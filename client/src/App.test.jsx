import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { sendVisit } from './api/visits.js';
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

  it('does not pitch the install to a signed-in user whose repositories could not be checked', async () => {
    mockApi({
      '/api/me': {
        data: {
          authEnabled: true,
          user: { id: 1, login: 'octocat', avatarUrl: null },
          repoCount: 0,
          accessTruncated: false,
          accessDegraded: true,
          demoRepos: [],
        },
      },
    });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/GitHub could not be reached/)).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: /Install free/ })).toHaveLength(0);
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

describe('visit beacon', () => {
  // Router navigations are transitions, so a page view is committed (and counted) only once the
  // lazy page has loaded. Load the pages up front so a busy test run does not outlast waitFor.
  beforeAll(() =>
    Promise.all([
      import('./pages/Dashboard.jsx'),
      import('./pages/ReviewDetail.jsx'),
      import('./pages/Admin.jsx'),
    ]),
  );

  const visits = (fetchMock) =>
    fetchMock.mock.calls
      .filter(([u]) => new URL(String(u)).pathname === '/api/visit')
      .map(([, init]) => ({ ...init, body: JSON.parse(init.body) }));

  it('sends one POST per page with the browser details, the first marked as the entry', async () => {
    const fetchMock = mockApi({ '/api/visit': { status: 204, body: {} } });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    await waitFor(() => expect(visits(fetchMock)).toHaveLength(1));
    const [first] = visits(fetchMock);
    expect(first.method).toBe('POST');
    expect(first.keepalive).toBe(true);
    expect(first.body).toMatchObject({
      path: '/nowhere',
      entry: true,
      timezone: expect.any(String),
      screen: expect.stringMatching(/^\d+x\d+$/),
      language: expect.any(String),
    });

    await userEvent.click(screen.getByRole('link', { name: /back to the dashboard/i }));
    await waitFor(() => expect(visits(fetchMock)).toHaveLength(2));
    expect(visits(fetchMock)[1].body).toMatchObject({ path: '/dashboard' });
    expect(visits(fetchMock)[1].body.entry).toBeUndefined();
  });

  it('does not count the admin page, or the same page twice in a row', () => {
    const fetchMock = mockApi({});
    sendVisit('/admin');
    sendVisit('/demo');
    sendVisit('/demo');
    expect(visits(fetchMock).map((v) => v.body.path)).toEqual(['/demo']);
  });

  const pings = (fetchMock) =>
    fetchMock.mock.calls
      .filter(([u]) => new URL(String(u)).pathname === '/api/visit/ping')
      .map(([, init]) => JSON.parse(init.body));

  it('sends the same visit id with every page of a tab, and campaign tags on the entry', () => {
    window.history.replaceState(null, '', '/?utm_source=linkedin&utm_campaign=launch&x=1');
    const fetchMock = mockApi({});
    sendVisit('/');
    sendVisit('/demo');
    window.history.replaceState(null, '', '/');
    const [first, second] = visits(fetchMock).map((v) => v.body);
    expect(first.visit).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(second.visit).toBe(first.visit);
    expect(first.utm).toEqual({ source: 'linkedin', campaign: 'launch' });
    expect(second.utm).toBeUndefined();
  });

  describe('check-ins', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it('checks in every minute while visible, with the visible time so far', () => {
      vi.useFakeTimers();
      const fetchMock = mockApi({});
      sendVisit('/demo');
      expect(pings(fetchMock)).toHaveLength(0);
      vi.advanceTimersByTime(60_000);
      vi.advanceTimersByTime(60_000);
      const [a, b] = pings(fetchMock);
      expect(a).toEqual({ visit: visits(fetchMock)[0].body.visit, activeMs: 60_000 });
      expect(b.activeMs).toBe(120_000);
    });

    it('stops the clock while the tab is hidden and reports when it hides', () => {
      vi.useFakeTimers();
      const fetchMock = mockApi({});
      let state = 'visible';
      vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => state);
      sendVisit('/demo');
      vi.advanceTimersByTime(10_000);
      state = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(pings(fetchMock).at(-1).activeMs).toBe(10_000);

      vi.advanceTimersByTime(120_000); // hidden: no check-ins, no time added
      expect(pings(fetchMock)).toHaveLength(1);

      state = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      vi.advanceTimersByTime(30_000);
      window.dispatchEvent(new Event('pagehide')); // tab closed: 10 s + 30 s visible
      expect(pings(fetchMock).at(-1).activeMs).toBe(40_000);
    });
  });

  it('never breaks the page when the request fails', async () => {
    mockApi({ '/api/visit': new TypeError('offline') });
    render(
      <MemoryRouter initialEntries={['/nowhere']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByText('Page not found')).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 0)); // let the failed request settle
  });
});
