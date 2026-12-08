import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import App from '../App.jsx';
import { mockApi, paramsOf, sampleReviewItem, samplePage, sampleStats } from '../test/mockApi.js';

const renderAt = (url = '/dashboard') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <App />
    </MemoryRouter>,
  );

describe('Dashboard', () => {
  // Load the lazily-loaded page once up front, so tests do not race the first import.
  beforeAll(() => import('./Dashboard.jsx'));

  it('shows a loading state, then the stats and the review table', async () => {
    const fetchMock = mockApi({
      '/api/stats': { data: sampleStats() },
      '/api/reviews': samplePage([
        sampleReviewItem(),
        sampleReviewItem({ id: 'b'.repeat(24), prTitle: 'Fix cache bug', status: 'partial' }),
      ]),
    });
    // Answer a little late, so the loading state is visible after the page chunk loads.
    const answer = fetchMock.getMockImplementation();
    fetchMock.mockImplementation(async (input) => {
      await new Promise((r) => setTimeout(r, 150));
      return answer(input);
    });
    renderAt();

    expect(await screen.findByText('Loading statistics…')).toBeInTheDocument();
    expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();

    const stat = (label) => screen.getByText(label).closest('div');
    expect(within(stat('Reviews')).getByText('12')).toBeInTheDocument();
    expect(within(stat('Issues found')).getByText('31')).toBeInTheDocument();
    expect(within(stat('Critical issues')).getByText('4')).toBeInTheDocument();
    expect(within(stat('Repositories')).getByText('2')).toBeInTheDocument();
    expect(within(stat('Helpful rate')).getByText('83%')).toBeInTheDocument();
    expect(within(stat('Helpful rate')).getByText('based on 6 votes')).toBeInTheDocument();
    expect(screen.getByText('Fix cache bug')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /bar chart/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Issues by category')).toHaveTextContent('Security');
  });

  it('explains how to get started when there are no reviews at all', async () => {
    mockApi({
      '/api/stats': {
        data: sampleStats({ totals: { reviews: 0, comments: 0, repos: 0 }, repos: [] }),
      },
      '/api/reviews': samplePage([]),
    });
    renderAt();
    expect(await screen.findByText('No reviews yet')).toBeInTheDocument();
    expect(screen.getByText(/Install the GitHub App/)).toBeInTheDocument();
  });

  it('shows an error with a retry button when the reviews request fails, and recovers', async () => {
    let fail = true;
    mockApi({
      '/api/stats': { data: sampleStats() },
      '/api/reviews': () =>
        fail
          ? {
              status: 500,
              body: { error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' } },
            }
          : samplePage([sampleReviewItem()]),
    });
    renderAt();

    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('says the server is unreachable (and hints at a cold start) on a network failure', async () => {
    mockApi({
      '/api/stats': new TypeError('Failed to fetch'),
      '/api/reviews': new TypeError('Failed to fetch'),
    });
    renderAt();
    const alerts = await screen.findAllByRole('alert');
    expect(alerts[0]).toHaveTextContent('Could not reach the server');
    expect(alerts[0]).toHaveTextContent(/free tier/i);
  });

  it('shows an error for the stats section without breaking the review table', async () => {
    mockApi({
      '/api/stats': {
        status: 500,
        body: { error: { code: 'INTERNAL_ERROR', message: 'Stats broke' } },
      },
      '/api/reviews': samplePage([sampleReviewItem()]),
    });
    renderAt();
    expect(await screen.findByText('Stats broke')).toBeInTheDocument();
    expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
  });

  describe('filters and pagination', () => {
    const setup = (url) => {
      const fetchMock = mockApi({
        '/api/stats': { data: sampleStats() },
        '/api/reviews': (u) => {
          const filtered =
            u.searchParams.get('severity') === 'info' &&
            u.searchParams.get('repo') === 'octocat/spoon-knife';
          return filtered
            ? samplePage([])
            : samplePage([sampleReviewItem()], {
                total: 45,
                totalPages: 3,
                page: Number(u.searchParams.get('page') ?? 1),
              });
        },
      });
      renderAt(url);
      return fetchMock;
    };

    it('asks the API for the selected severity and goes back to page 1', async () => {
      const fetchMock = setup('/dashboard?page=2');
      await screen.findByText('Add user lookup endpoint');
      expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({ page: '2', limit: '20' });

      await userEvent.selectOptions(screen.getByLabelText('Has issues of severity'), 'critical');

      await waitFor(() =>
        expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({
          severity: 'critical',
          page: '1',
        }),
      );
    });

    it('asks the API for the selected repository', async () => {
      const fetchMock = setup('/dashboard');
      await screen.findByText('Add user lookup endpoint');
      await userEvent.selectOptions(screen.getByLabelText('Repository'), 'octocat/spoon-knife');
      await waitFor(() =>
        expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({ repo: 'octocat/spoon-knife' }),
      );
    });

    it('starts from the filters and page in the URL', async () => {
      const fetchMock = setup('/dashboard?repo=octocat/hello-world&severity=warning&page=3');
      await screen.findByText('Add user lookup endpoint');
      expect(paramsOf(fetchMock, '/api/reviews')).toEqual({
        page: '3',
        limit: '20',
        repo: 'octocat/hello-world',
        severity: 'warning',
      });
      expect(screen.getByLabelText('Has issues of severity')).toHaveValue('warning');
    });

    it('ignores a garbage page or severity in the URL', async () => {
      const fetchMock = setup('/dashboard?page=abc&severity=blocker');
      await screen.findByText('Add user lookup endpoint');
      expect(paramsOf(fetchMock, '/api/reviews')).toEqual({ page: '1', limit: '20' });
    });

    it('moves between pages', async () => {
      const fetchMock = setup('/dashboard');
      await screen.findByText('Page 1 of 3');
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      await waitFor(() => expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({ page: '2' }));
      expect(await screen.findByText('Page 2 of 3')).toBeInTheDocument();
    });

    it('offers to clear filters when nothing matches, and clearing refetches', async () => {
      const fetchMock = setup('/dashboard?repo=octocat/spoon-knife&severity=info');
      expect(await screen.findByText('No reviews match these filters')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
      expect(paramsOf(fetchMock, '/api/reviews')).toEqual({ page: '1', limit: '20' });
    });

    it('ignores a repo in the URL that the API would refuse', async () => {
      const fetchMock = setup('/dashboard?repo=acme&severity=warning');
      await screen.findByText('Add user lookup endpoint');
      expect(paramsOf(fetchMock, '/api/reviews')).toEqual({
        page: '1',
        limit: '20',
        severity: 'warning',
      });
      expect(screen.getByLabelText('Repository')).toHaveValue('');
      expect(screen.queryByRole('alert')).toBeNull();
    });
  });

  describe('while the next request loads', () => {
    // Answers requests that match `held` only once release() is called.
    const setup = (url, held) => {
      let release;
      const gate = new Promise((r) => {
        release = r;
      });
      const fetchMock = mockApi({
        '/api/stats': { data: sampleStats() },
        '/api/reviews': (u) =>
          u.searchParams.get('repo') === 'octocat/spoon-knife'
            ? samplePage([])
            : samplePage([sampleReviewItem()], {
                total: 90,
                totalPages: 5,
                page: Number(u.searchParams.get('page') ?? 1),
              }),
      });
      const answer = fetchMock.getMockImplementation();
      fetchMock.mockImplementation(async (input) => {
        const u = new URL(String(input));
        if (u.pathname === '/api/reviews' && held(u)) await gate;
        return answer(input);
      });
      renderAt(url);
      return { fetchMock, release: () => release() };
    };

    it('does not show the previous page number, and pages from the URL', async () => {
      const { fetchMock, release } = setup('/dashboard?page=3', (u) =>
        u.searchParams.has('severity'),
      );
      expect(await screen.findByText('Page 3 of 5')).toBeInTheDocument();

      await userEvent.selectOptions(screen.getByLabelText('Has issues of severity'), 'critical');
      await waitFor(() =>
        expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({
          severity: 'critical',
          page: '1',
        }),
      );
      // The old response said page 3 of 5; its Next would ask for page 4 of the new filter.
      expect(screen.queryByRole('navigation', { name: 'Pagination' })).toBeNull();

      release();
      expect(await screen.findByText('Page 1 of 5')).toBeInTheDocument();
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      await waitFor(() =>
        expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({
          severity: 'critical',
          page: '2',
        }),
      );
    });

    it('does not flash "No reviews yet" after clearing a filter that matched nothing', async () => {
      const { release } = setup(
        '/dashboard?repo=octocat/spoon-knife',
        (u) => !u.searchParams.has('repo'),
      );
      expect(await screen.findByText('No reviews match these filters')).toBeInTheDocument();

      await userEvent.click(screen.getByRole('button', { name: 'Clear filters' }));

      expect(await screen.findByText('Loading reviews…')).toBeInTheDocument();
      expect(screen.queryByText('No reviews yet')).toBeNull();
      expect(screen.queryByText(/Install the GitHub App/)).toBeNull();
      expect(screen.queryByText('No reviews match these filters')).toBeNull();

      release();
      expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
    });
  });

  describe('a page past the end', () => {
    // 12 reviews on one page, or 45 on three: any later page is empty.
    const setup = (url, { total = 12, totalPages = 1 } = {}) => {
      const fetchMock = mockApi({
        '/api/stats': { data: sampleStats() },
        '/api/reviews': (u) => {
          const page = Number(u.searchParams.get('page') ?? 1);
          return page > totalPages
            ? { data: [], pagination: { page, limit: 20, total, totalPages } }
            : samplePage([sampleReviewItem()], { page, total, totalPages });
        },
      });
      renderAt(url);
      return fetchMock;
    };

    it('says the page is empty instead of "no reviews yet", and leads back to page 1', async () => {
      const fetchMock = setup('/dashboard?page=3');
      expect(await screen.findByText('This page is empty')).toBeInTheDocument();
      expect(screen.queryByText('No reviews yet')).toBeNull();
      expect(screen.queryByText(/Install the GitHub App/)).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'Back to page 1' }));
      expect(await screen.findByText('Add user lookup endpoint')).toBeInTheDocument();
      expect(paramsOf(fetchMock, '/api/reviews')).toEqual({ page: '1', limit: '20' });
    });

    it('offers the last page when there are several, without a "Page 5 of 3" control', async () => {
      const fetchMock = setup('/dashboard?page=5', { total: 45, totalPages: 3 });
      expect(await screen.findByText('This page is empty')).toBeInTheDocument();
      expect(screen.queryByText('Page 5 of 3')).toBeNull();

      await userEvent.click(screen.getByRole('button', { name: 'Go to the last page (3)' }));
      expect(await screen.findByText('Page 3 of 3')).toBeInTheDocument();
      expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({ page: '3' });
    });

    it('caps a page number beyond what the API accepts instead of showing an error', async () => {
      const fetchMock = setup('/dashboard?page=10001');
      expect(await screen.findByText('This page is empty')).toBeInTheDocument();
      expect(paramsOf(fetchMock, '/api/reviews')).toMatchObject({ page: '10000' });
    });
  });
});
