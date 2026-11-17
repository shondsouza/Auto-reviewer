import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '../test/mockApi.js';
import AccountMenu from './AccountMenu.jsx';

const user = { id: 1, login: 'octocat', avatarUrl: 'https://avatars.githubusercontent.com/u/1' };
const original = window.location;
let assign;
beforeEach(() => {
  assign = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...original, origin: original.origin, assign },
  });
});
afterEach(() => {
  Object.defineProperty(window, 'location', { configurable: true, value: original });
});

describe('AccountMenu', () => {
  it('shows nothing before the account state is known, or when sign-in is switched off', () => {
    const { container, rerender } = render(<AccountMenu me={null} returnTo="/" />);
    expect(container).toBeEmptyDOMElement();
    rerender(<AccountMenu me={{ authEnabled: false, user: null }} returnTo="/" />);
    expect(container).toBeEmptyDOMElement();
  });

  it('offers "Sign in with GitHub" to a visitor, remembering the current page', () => {
    render(<AccountMenu me={{ authEnabled: true, user: null }} returnTo="/reviews/abc?x=1" />);
    expect(screen.getByRole('link', { name: 'Sign in with GitHub' })).toHaveAttribute(
      'href',
      '/auth/login?returnTo=%2Freviews%2Fabc%3Fx%3D1',
    );
  });

  it('shows the signed-in user and keeps the sign-out option in a menu', async () => {
    render(<AccountMenu me={{ authEnabled: true, user }} returnTo="/" />);
    const toggle = screen.getByRole('button', { name: /octocat/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('menuitem', { name: 'Sign out' })).toBeInTheDocument();
  });

  it('closes on Escape and on a click elsewhere', async () => {
    render(
      <>
        <p>elsewhere</p>
        <AccountMenu me={{ authEnabled: true, user }} returnTo="/" />
      </>,
    );
    await userEvent.click(screen.getByRole('button', { name: /octocat/ }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /octocat/ }));
    await userEvent.click(screen.getByText('elsewhere'));
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument();
  });

  it('signs out on the server, then reloads the dashboard from "/"', async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<AccountMenu me={{ authEnabled: true, user }} returnTo="/" />);
    await userEvent.click(screen.getByRole('button', { name: /octocat/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/'));
    expect(fetchMock.mock.calls[0][1].method).toBe('POST');
  });

  it('says so, and stays signed in as far as the screen goes, when sign-out fails', async () => {
    mockApi({ '/auth/logout': { status: 500, body: {} } });
    render(<AccountMenu me={{ authEnabled: true, user }} returnTo="/" />);
    await userEvent.click(screen.getByRole('button', { name: /octocat/ }));
    await userEvent.click(screen.getByRole('menuitem', { name: 'Sign out' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not sign out');
    expect(assign).not.toHaveBeenCalled();
  });

  it('has no image alt text noise: the avatar is decorative next to the name', () => {
    render(<AccountMenu me={{ authEnabled: true, user }} returnTo="/" />);
    expect(document.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('shows an Admin link only to admins', async () => {
    const { rerender } = render(
      <AccountMenu me={{ authEnabled: true, user, isAdmin: true }} returnTo="/" />,
    );
    await userEvent.click(screen.getByRole('button', { name: /octocat/ }));
    expect(screen.getByRole('menuitem', { name: 'Admin' })).toHaveAttribute('href', '/admin');
    rerender(<AccountMenu me={{ authEnabled: true, user, isAdmin: false }} returnTo="/" />);
    expect(screen.queryByRole('menuitem', { name: 'Admin' })).not.toBeInTheDocument();
  });
});
