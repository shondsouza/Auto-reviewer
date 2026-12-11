import { render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import App from '../App.jsx';
import { mockApi, sampleAdminStats } from '../test/mockApi.js';

const open = () =>
  render(
    <MemoryRouter initialEntries={['/admin']}>
      <App />
    </MemoryRouter>,
  );

describe('Admin page', () => {
  // Load the lazily-loaded page once up front, so tests do not race the first import.
  beforeAll(() => import('./Admin.jsx'));

  it('shows installs, quota, helpful rate and the per-day table', async () => {
    mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
    open();
    expect(await screen.findByRole('heading', { name: 'Admin' })).toBeInTheDocument();
    const stat = (label) => screen.getByText(label).closest('div');
    expect(within(stat('Installations')).getByText('4')).toBeInTheDocument();
    expect(within(stat('Installations')).getByText('5 ever installed')).toBeInTheDocument();
    expect(within(stat('Active installations')).getByText('3')).toBeInTheDocument();
    expect(within(stat('Tokens used today')).getByText('42,000')).toBeInTheDocument();
    expect(within(stat('Helpful rate')).getByText('75%')).toBeInTheDocument();
    const daily = screen.getByRole('heading', { name: 'Last 14 days' }).closest('section');
    expect(within(daily).getAllByRole('row')).toHaveLength(15); // header + 14 days
  });

  it('shows visitor counts, top pages, referrers and each recent visit in detail', async () => {
    mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
    open();
    expect(await screen.findByRole('heading', { name: 'Visitors' })).toBeInTheDocument();
    const stat = (label) => screen.getByText(label).closest('div');
    expect(within(stat('Page views today')).getByText('9')).toBeInTheDocument();
    expect(within(stat('Visitors, 7 days')).getByText('21')).toBeInTheDocument();
    expect(screen.getByText('(direct)')).toBeInTheDocument();

    const table = screen.getByRole('table', { name: 'Recent page views' });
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

  it('shows who is online now, how visits arrived and each visit in detail', async () => {
    mockApi({ '/api/admin/stats': { data: sampleAdminStats() }, '/api/me': { data: {} } });
    open();
    const online = await screen.findByRole('table', { name: 'Online now' });
    expect(screen.getByRole('heading', { name: /Online now \(1\)/ })).toBeInTheDocument();
    const [, now] = within(online).getAllByRole('row');
    for (const text of [
      '@octo',
      '/reviews/:id',
      'Mumbai, MH, IN',
      '198.51.100.0',
      'Desktop · Chrome 131 · Windows',
      'Search · Google',
      '1m 35s',
      'just now',
    ]) {
      expect(within(now).getByText(text)).toBeInTheDocument();
    }

    const stat = (label) => screen.getByText(label).closest('div');
    expect(within(stat('Avg. time on site')).getByText('1m 35s')).toBeInTheDocument();
    expect(within(stat('Bounce rate')).getByText('40%')).toBeInTheDocument();
    const campaigns = screen
      .getByRole('heading', { name: 'Campaigns (7 days)' })
      .closest('section');
    expect(within(campaigns).getByText('linkedin / social / launch')).toBeInTheDocument();

    const [, visit] = within(screen.getByRole('table', { name: 'Recent visits' })).getAllByRole(
      'row',
    );
    for (const text of ['/ → /demo → /reviews/:id', 'linkedin / social / launch', '1920x1080']) {
      expect(within(visit).getByText(text)).toBeInTheDocument();
    }
  });

  it('still renders when the server sends no visitor data', async () => {
    mockApi({
      '/api/admin/stats': { data: sampleAdminStats({ visitors: undefined }) },
      '/api/me': { data: {} },
    });
    open();
    expect(await screen.findByRole('heading', { name: 'Visitors' })).toBeInTheDocument();
    expect(screen.getAllByText('No visits yet.').length).toBeGreaterThan(0);
  });

  it('shows "Not found" to a non-admin (the API answers 404)', async () => {
    mockApi({ '/api/me': { data: {} } });
    open();
    await waitFor(() => expect(screen.getByText('Not found')).toBeInTheDocument());
    expect(screen.queryByText('Installations')).not.toBeInTheDocument();
  });
});
