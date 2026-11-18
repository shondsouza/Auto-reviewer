import { cleanup, render, screen, within, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { mockApi, samplePage, sampleReviewItem, sampleStats } from '../test/mockApi.js';

const me = (user) => ({
  data: {
    authEnabled: true,
    user,
    repoCount: user ? 1 : 0,
    accessTruncated: false,
    accessDegraded: false,
    demoRepos: ['octocat/hello-world'],
    isAdmin: false,
  },
});
const visitor = me(null);
const member = me({ id: 1, login: 'octocat', avatarUrl: null });

function Path() {
  const { pathname } = useLocation();
  return <output data-testid="path">{pathname}</output>;
}

const renderAt = (url, meBody) => {
  mockApi({
    '/api/me': meBody,
    '/api/stats': { data: sampleStats() },
    '/api/reviews': samplePage([sampleReviewItem()]),
  });
  return render(
    <MemoryRouter initialEntries={[url]}>
      <App />
      <Path />
    </MemoryRouter>,
  );
};
const path = () => screen.getByTestId('path').textContent;
const landingH1 = { level: 1, name: /catch the real bugs/i };

describe('routing', () => {
  // Load the lazily-loaded page once up front, so tests do not race the first import.
  beforeAll(() => import('./Dashboard.jsx'));

  it('shows a logged-out visitor the landing page at "/", with one h1', async () => {
    renderAt('/', visitor);
    expect(screen.getByRole('heading', landingH1)).toBeVisible();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(await screen.findByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute(
      'href',
      '/auth/login?returnTo=%2Fdashboard',
    );
    expect(path()).toBe('/');
  });

  it('shows the landing page straight away, before sign-in status is known', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', landingH1)).toBeVisible();
  });

  it('sends a signed-in user from "/" to their dashboard', async () => {
    renderAt('/', member);
    await waitFor(() => expect(path()).toBe('/dashboard'));
    expect(screen.queryByRole('heading', landingH1)).toBeNull();
    expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /octocat/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeInTheDocument();
  });

  it('shows the demo dashboard with the demo banner at "/demo"', async () => {
    renderAt('/demo', visitor);
    expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
    expect(await screen.findByText('Demo data.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Live demo' })).toBeInTheDocument();
    expect(document.title).toBe('Live demo · AutoReviewer');
    expect(path()).toBe('/demo');
  });

  it('sends a logged-out visitor from "/dashboard" to the demo', async () => {
    renderAt('/dashboard', visitor);
    await waitFor(() => expect(path()).toBe('/demo'));
    expect(await screen.findByText('Demo data.')).toBeInTheDocument();
  });

  it('sends a signed-in user from "/demo" to their own dashboard', async () => {
    renderAt('/demo', member);
    await waitFor(() => expect(path()).toBe('/dashboard'));
  });

  it('shows the failed sign-in notice on the landing page', async () => {
    renderAt('/?login=failed', visitor);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in did not complete');
  });

  it('offers "Install free" to logged-out visitors', async () => {
    renderAt('/privacy', visitor);
    expect((await screen.findAllByRole('link', { name: /install free/i })).length).toBeGreaterThan(
      0,
    );
  });

  it('hides "Install free" once the signed-in user has the App on a repository', async () => {
    renderAt('/privacy', member);
    await screen.findByText('octocat');
    expect(screen.queryByRole('link', { name: /install free/i })).toBeNull();
  });

  it('points the header logo at the dashboard for a signed-in user, and home for a visitor', async () => {
    renderAt('/privacy', member);
    await screen.findByText('octocat');
    expect(screen.getByRole('link', { name: 'AutoReviewer' })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });

  it('points the header logo home for a visitor', async () => {
    renderAt('/privacy', visitor);
    await screen.findAllByRole('link', { name: 'Sign in with GitHub' });
    expect(screen.getByRole('link', { name: 'AutoReviewer' })).toHaveAttribute('href', '/');
  });

  it('does not flash the landing page at "/" for a browser that was signed in last time', () => {
    localStorage.setItem('autoreviewer:signed-in', '1');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.queryByRole('heading', landingH1)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/opening your dashboard/i);
  });

  it('remembers the hint after a lookup, and drops it after a logged-out answer', async () => {
    renderAt('/dashboard', member);
    await screen.findByText('octocat');
    expect(localStorage.getItem('autoreviewer:signed-in')).toBe('1');
    cleanup();
    renderAt('/', visitor);
    await screen.findAllByRole('link', { name: 'Sign in with GitHub' });
    expect(localStorage.getItem('autoreviewer:signed-in')).toBe('0');
  });

  it('links the dashboard header to the demo for visitors', async () => {
    renderAt('/privacy', visitor);
    for (const nav of ['Main', 'Pages']) {
      const links = within(await screen.findByRole('navigation', { name: nav }));
      expect(links.getByRole('link', { name: 'Demo' })).toHaveAttribute('href', '/demo');
    }
  });
});
