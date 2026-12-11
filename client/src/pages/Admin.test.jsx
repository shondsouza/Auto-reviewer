import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { mockApi, sampleAdminStats } from '../test/mockApi.js';

const open = (path = '/admin') =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );

const kpi = (label) => screen.getByText(label).closest('div, button');

describe('Admin page', () => {
  // Load the lazily-loaded page once up front, so tests do not race the first import.
  beforeAll(() => import('./Admin.jsx'));
  afterEach(() => {
    vi.useRealTimers();
  });

  describe('Overview tab', () => {
    it('shows who is online, installs, helpful rate, quota meters and the 14-day chart', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open();
      expect(await screen.findByRole('heading', { name: 'Admin' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(within(kpi('Online now')).getByText('1')).toBeInTheDocument();
      expect(within(kpi('Visitors today')).getByText('4')).toBeInTheDocument();
      expect(within(kpi('Installations')).getByText('4')).toBeInTheDocument();
      expect(
        within(kpi('Installations')).getByText('3 active · 5 ever installed'),
      ).toBeInTheDocument();
      expect(within(kpi('Helpful rate')).getByText('75%')).toBeInTheDocument();

      const tokens = screen.getByRole('progressbar', { name: 'Groq tokens' });
      expect(tokens).toHaveAttribute('aria-valuenow', '23'); // 42,000 of 180,000
      expect(screen.getByRole('progressbar', { name: 'Files reviewed' })).toHaveAttribute(
        'aria-valuenow',
        '35', // 7 of 2 installations × 10
      );
      expect(
        screen.getByRole('img', { name: /4 visitors in the last 14 days/ }),
      ).toBeInTheDocument();
    });

    it('switches the chart metric and shows every number as a table', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open();
      await userEvent.click(await screen.findByRole('button', { name: 'PRs' }));
      expect(screen.getByRole('button', { name: 'PRs' })).toHaveAttribute('aria-pressed', 'true');
      expect(screen.getByRole('img', { name: /2 prs in the last 14 days/ })).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Show table' }));
      const daily = screen.getByRole('heading', { name: 'Last 14 days' }).closest('section');
      expect(within(daily).getAllByRole('row')).toHaveLength(15); // header + 14 days
    });

    it('opens the Visitors tab from the "Online now" number', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open();
      await userEvent.click(await screen.findByRole('button', { name: /Online now/ }));
      expect(screen.getByRole('tab', { name: /Visitors/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
      expect(screen.getByRole('list', { name: 'Online now' })).toBeInTheDocument();
    });
  });

  describe('Visitors tab', () => {
    it('shows each online visitor with page, place, device, source and time', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open('/admin?tab=visitors');
      const online = await screen.findByRole('list', { name: 'Online now' });
      const [card] = within(online).getAllByRole('listitem');
      for (const text of [
        '@octo',
        '/reviews/:id',
        'Mumbai, MH, IN',
        'Desktop · Chrome 131 · Windows',
        '1m 35s on site',
        '3 pages',
        'just now',
      ]) {
        expect(within(card).getByText(text)).toBeInTheDocument();
      }
      expect(within(card).getByText('Search')).toBeInTheDocument();
      expect(within(card).getByText('· Google')).toBeInTheDocument();
    });

    it('shows engagement, sources with shares, pages and campaigns', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open('/admin?tab=visitors');
      await screen.findByRole('list', { name: 'Online now' });
      expect(within(kpi('Avg. time on site')).getByText('1m 35s')).toBeInTheDocument();
      expect(within(kpi('Bounce rate')).getByText('40%')).toBeInTheDocument();
      const arrived = screen.getByRole('list', { name: 'How they arrived' });
      expect(within(arrived).getByText('Search')).toBeInTheDocument();
      expect(within(arrived).getByText('58%')).toBeInTheDocument(); // 7 of 12
      expect(
        within(screen.getByRole('list', { name: 'Campaigns' })).getByText(
          'linkedin / social / launch',
        ),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole('list', { name: 'Top pages' })).getByText('/demo'),
      ).toBeInTheDocument();
    });

    it('opens a visit to show its pages, address, device and more', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open('/admin?tab=visitors');
      const visits = await screen.findByRole('list', { name: 'Recent visits' });
      const toggle = within(visits).getByRole('button', { name: /@octo/ });
      expect(toggle).toHaveAttribute('aria-expanded', 'false');
      expect(screen.queryByText('198.51.100.0')).toBeNull();

      await userEvent.click(toggle);
      expect(toggle).toHaveAttribute('aria-expanded', 'true');
      const details = document.getElementById(toggle.getAttribute('aria-controls'));
      for (const text of [
        '/ → /demo → /reviews/:id',
        '198.51.100.0',
        'linkedin / social / launch',
        'google.com',
        '1920x1080',
        'Asia/Kolkata',
        'en-IN',
        '9f8e7d6c',
      ]) {
        expect(within(details).getByText(text)).toBeInTheDocument();
      }
    });
  });

  describe('Log tab', () => {
    it('lists each page view with every detail', async () => {
      mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
      open('/admin?tab=log');
      const table = await screen.findByRole('table', { name: 'Recent page views' });
      const [, row] = within(table).getAllByRole('row');
      for (const text of [
        '203.0.113.7',
        'Bengaluru, KA, IN',
        'Mobile',
        'Safari 17',
        'iOS 17.5',
        '390x844',
        'Asia/Kolkata',
        'en-IN',
        'news.ycombinator.com',
        '1a2b3c4d',
      ]) {
        expect(within(row).getByText(text)).toBeInTheDocument();
      }
    });
  });

  it('moves between tabs with the arrow keys', async () => {
    mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
    open();
    const overview = await screen.findByRole('tab', { name: 'Overview' });
    overview.focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Visitors/ })).toHaveFocus();
    expect(screen.getByRole('tab', { name: /Visitors/ })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{End}');
    expect(screen.getByRole('tab', { name: 'Log' })).toHaveAttribute('aria-selected', 'true');
  });

  it('keeps the last numbers on screen when a background refresh fails', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let offline = false;
    mockApi({
      '/api/admin/stats': () => (offline ? new TypeError('offline') : { data: sampleAdminStats() }),
      '/api/me': { data: {} },
    });
    open();
    expect(await screen.findByText(/Live · updated/)).toBeInTheDocument();

    offline = true;
    await act(async () => {
      vi.advanceTimersByTime(30_000);
    });
    expect(await screen.findByText(/Could not refresh/)).toBeInTheDocument();
    expect(within(kpi('Helpful rate')).getByText('75%')).toBeInTheDocument();
  });

  it('still renders when the server sends no visitor data', async () => {
    mockApi({
      '/api/admin/stats': { data: sampleAdminStats({ visitors: undefined }) },
      '/api/me': { data: {} },
    });
    open('/admin?tab=visitors');
    expect(await screen.findByText('Nobody is on the site right now.')).toBeInTheDocument();
    expect(screen.getAllByText('No visits yet.').length).toBeGreaterThan(0);
  });

  it('shows "Not found" to a non-admin (the API answers 404)', async () => {
    mockApi({ '/api/me': { data: {} } });
    open();
    await waitFor(() => expect(screen.getByText('Not found')).toBeInTheDocument());
    expect(screen.queryByText('Installations')).not.toBeInTheDocument();
  });
});
