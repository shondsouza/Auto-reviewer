import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeAll, describe, expect, it } from 'vitest';
import App from '../App.jsx';
import { mockApi, sampleDetail } from '../test/mockApi.js';

const ID = 'a'.repeat(24);
const renderDetail = (id = ID) =>
  render(
    <MemoryRouter initialEntries={[`/reviews/${id}`]}>
      <App />
    </MemoryRouter>,
  );

describe('ReviewDetail', () => {
  // Load the lazily-loaded page once up front, so tests do not race the first import.
  beforeAll(() => import('./ReviewDetail.jsx'));

  it('shows the PR, a link to it on GitHub, the facts and each finding', async () => {
    mockApi({ [`/api/reviews/${ID}`]: { data: sampleDetail() } });
    renderDetail();

    expect(
      await screen.findByRole('heading', { name: 'Add user lookup endpoint' }),
    ).toBeInTheDocument();
    const link = screen.getByRole('link', { name: 'View pull request on GitHub' });
    expect(link).toHaveAttribute('href', 'https://github.com/octocat/hello-world/pull/42');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(screen.getByText('9fceb02')).toBeInTheDocument();
    expect(screen.getByText('groq')).toBeInTheDocument();

    const findings = within(screen.getByRole('region', { name: 'Findings' }));
    expect(findings.getByText('Critical')).toBeInTheDocument();
    expect(findings.getByText('security')).toBeInTheDocument();
    expect(findings.getByText('src/users.js:5')).toBeInTheDocument();
    expect(findings.getByText('SQL injection.')).toBeInTheDocument();
    expect(findings.getByText(/Use placeholders\./)).toBeInTheDocument();
  });

  it('lists reviewed and skipped files with the reason for each skip', async () => {
    mockApi({ [`/api/reviews/${ID}`]: { data: sampleDetail() } });
    renderDetail();
    const files = within(await screen.findByRole('region', { name: 'Files' }));
    expect(files.getByText('src/users.js')).toBeInTheDocument();
    expect(files.getByText(/Lock file/)).toBeInTheDocument();
  });

  it('says so when no issues were found', async () => {
    mockApi({ [`/api/reviews/${ID}`]: { data: sampleDetail({ comments: [], totalFindings: 0 }) } });
    renderDetail();
    expect(await screen.findByText('No significant issues were found.')).toBeInTheDocument();
  });

  it('does not claim the code is clean when the review failed', async () => {
    mockApi({
      [`/api/reviews/${ID}`]: {
        data: sampleDetail({
          status: 'failed',
          error: 'all_files_failed',
          comments: [],
          totalFindings: 0,
          filesReviewed: [],
        }),
      },
    });
    renderDetail();
    const findings = within(await screen.findByRole('region', { name: 'Findings' }));
    expect(findings.queryByText(/No significant issues/)).toBeNull();
    expect(findings.getByText(/not reviewed, so there are no findings/i)).toBeInTheDocument();
  });

  it('does not claim the code is clean while the review is still running', async () => {
    mockApi({
      [`/api/reviews/${ID}`]: {
        data: sampleDetail({ status: 'in_progress', comments: [], totalFindings: 0 }),
      },
    });
    renderDetail();
    const findings = within(await screen.findByRole('region', { name: 'Findings' }));
    expect(findings.queryByText(/No significant issues/)).toBeNull();
    expect(findings.getByText(/still running/i)).toBeInTheDocument();
  });

  it('limits the no-issues claim of a partial review to the files reviewed', async () => {
    mockApi({
      [`/api/reviews/${ID}`]: {
        data: sampleDetail({ status: 'partial', comments: [], totalFindings: 0 }),
      },
    });
    renderDetail();
    expect(
      await screen.findByText('No significant issues were found in the files that were reviewed.'),
    ).toBeInTheDocument();
  });

  it('says how many findings were cut by the per-PR limit', async () => {
    mockApi({ [`/api/reviews/${ID}`]: { data: sampleDetail({ totalFindings: 9 }) } });
    renderDetail();
    expect(await screen.findByText('Showing the 1 most severe of 9 findings.')).toBeInTheDocument();
  });

  it('explains a failed review in plain words', async () => {
    mockApi({
      [`/api/reviews/${ID}`]: {
        data: sampleDetail({
          status: 'failed',
          error: 'all_files_failed',
          comments: [],
          totalFindings: 0,
        }),
      },
    });
    renderDetail();
    expect(await screen.findByRole('alert')).toHaveTextContent('No file could be reviewed');
  });

  it('lists files that could not be reviewed', async () => {
    mockApi({
      [`/api/reviews/${ID}`]: {
        data: sampleDetail({
          status: 'partial',
          filesFailed: [{ path: 'src/bad.js', error: 'invalid_output' }],
        }),
      },
    });
    renderDetail();
    expect(await screen.findByText('src/bad.js')).toBeInTheDocument();
    expect(screen.getByText(/the AI returned an unusable answer/)).toBeInTheDocument();
    expect(screen.getByText('Partial')).toBeInTheDocument();
  });

  it('does not link out to anything that is not GitHub', async () => {
    mockApi({ [`/api/reviews/${ID}`]: { data: sampleDetail({ prUrl: 'javascript:alert(1)' }) } });
    renderDetail();
    await screen.findByRole('heading', { name: 'Add user lookup endpoint' });
    expect(screen.queryByRole('link', { name: /view pull request/i })).not.toBeInTheDocument();
  });

  it('shows "not found" for an unknown review and for a malformed id', async () => {
    mockApi({
      [`/api/reviews/${ID}`]: {
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Review not found' } },
      },
      '/api/reviews/bogus': {
        status: 400,
        body: { error: { code: 'VALIDATION_ERROR', message: 'Invalid params' } },
      },
    });
    const first = renderDetail();
    expect(await screen.findByText('Review not found')).toBeInTheDocument();
    first.unmount();
    renderDetail('bogus');
    expect(await screen.findByText('Review not found')).toBeInTheDocument();
  });

  it('shows an error with a retry button for other failures', async () => {
    let fail = true;
    mockApi({
      [`/api/reviews/${ID}`]: () =>
        fail
          ? { status: 500, body: { error: { code: 'INTERNAL_ERROR', message: 'Boom' } } }
          : { data: sampleDetail() },
    });
    renderDetail();
    expect(await screen.findByRole('alert')).toHaveTextContent('Boom');
    fail = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { name: 'Add user lookup endpoint' }),
    ).toBeInTheDocument();
  });

  it('links back to the dashboard', async () => {
    mockApi({ [`/api/reviews/${ID}`]: { data: sampleDetail() } });
    renderDetail();
    expect(await screen.findByRole('link', { name: /all reviews/i })).toHaveAttribute(
      'href',
      '/dashboard',
    );
  });
});
