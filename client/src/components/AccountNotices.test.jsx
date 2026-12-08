import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import AccountNotices from './AccountNotices.jsx';

const renderNotices = (me, url = '/') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AccountNotices me={me} returnTo="/reviews/abc" />
    </MemoryRouter>,
  );
const user = { id: 1, login: 'octocat', avatarUrl: null };
const base = { authEnabled: true, accessTruncated: false, accessDegraded: false, repoCount: 3 };

describe('AccountNotices', () => {
  it('says "Demo data" to a logged-out visitor, with a way to sign in', () => {
    renderNotices({ ...base, user: null, repoCount: 0 });
    expect(screen.getByText('Demo data.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute(
      'href',
      '/auth/login?returnTo=%2Freviews%2Fabc',
    );
  });

  it('still labels the data as demo when sign-in is switched off, without a sign-in link', () => {
    renderNotices({ ...base, authEnabled: false, user: null });
    expect(screen.getByText('Demo data.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /sign in/i })).not.toBeInTheDocument();
  });

  it('shows nothing while the account state is unknown', () => {
    const { container } = renderNotices(null);
    expect(container).toBeEmptyDOMElement();
  });

  it('asks a signed-in user with no repositories to install the App', () => {
    renderNotices({ ...base, user, repoCount: 0 });
    const link = screen.getByRole('link', { name: 'Install it on a repository' });
    expect(link.getAttribute('href')).toMatch(
      /^https:\/\/github\.com\/apps\/.+\/installations\/new$/,
    );
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByText('Demo data.')).not.toBeInTheDocument();
  });

  it('shows no banner to a signed-in user who has repositories', () => {
    const { container } = renderNotices({ ...base, user });
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ['failed', /did not complete/],
    ['cancelled', /was cancelled/],
  ])('reports a login that ended as "%s"', (result, text) => {
    renderNotices({ ...base, user: null }, `/?login=${result}`);
    expect(screen.getByRole('alert')).toHaveTextContent(text);
  });

  it('ignores an unknown login result (it cannot be used to inject text)', () => {
    renderNotices({ ...base, user: null }, '/?login=%3Cb%3Ehi%3C/b%3E');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('explains when GitHub could not be asked, so reviews cannot be shown', () => {
    renderNotices({ ...base, user, accessDegraded: true });
    expect(screen.getByRole('status')).toHaveTextContent(/could not be reached/);
  });

  it('does not say the App is not installed when the repositories could not be checked', () => {
    // A degraded check reports repoCount 0 because nothing could be read, not because the App
    // is missing: only the "could not be reached" notice is true.
    renderNotices({ ...base, user, repoCount: 0, accessDegraded: true });
    expect(screen.queryByText(/not installed on any of your repositories/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Install it on a repository' })).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent(/could not be reached/);
  });

  it('says when the repository list was cut at the safety limit', () => {
    renderNotices({ ...base, user, accessTruncated: true });
    expect(screen.getByRole('status')).toHaveTextContent(/first 1,000/);
  });
});
