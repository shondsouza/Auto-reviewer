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
    expect(screen.getAllByRole('row')).toHaveLength(15); // header + 14 days
  });

  it('shows "Not found" to a non-admin (the API answers 404)', async () => {
    mockApi({ '/api/me': { data: {} } });
    open();
    await waitFor(() => expect(screen.getByText('Not found')).toBeInTheDocument());
    expect(screen.queryByText('Installations')).not.toBeInTheDocument();
  });
});
