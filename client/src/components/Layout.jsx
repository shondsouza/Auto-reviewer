import { Link, Outlet, useLocation } from 'react-router-dom';
import { useMe } from '../hooks/useMe.js';
import AccountMenu from './AccountMenu.jsx';
import AccountNotices from './AccountNotices.jsx';

const SOURCE_URL = 'https://github.com/shondsouza/Auto-reviewer';

/** Page frame: skip link, header with the app name, centred content, footer. */
export default function Layout() {
  const { me } = useMe();
  const { pathname, search } = useLocation();
  const returnTo = `${pathname}${search}`;
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="sr-only rounded-md bg-surface px-3 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus-visible:outline-2 focus-visible:outline-series"
      >
        Skip to content
      </a>
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-baseline gap-3">
            <Link
              to="/"
              className="inline-flex min-h-9 items-center rounded-md text-lg font-semibold focus-visible:outline-2 focus-visible:outline-series"
            >
              🛡️ AutoReviewer
            </Link>
            <span className="hidden text-sm text-ink-3 sm:inline">AI pull request reviews</span>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-9 items-center rounded-md border border-line px-3 text-sm text-ink-2 hover:bg-page focus-visible:outline-2 focus-visible:outline-series"
            >
              Source <span className="sr-only">on GitHub (opens in a new tab)</span>
            </a>
            <AccountMenu me={me} returnTo={returnTo} />
          </div>
        </div>
      </header>
      <AccountNotices me={me} returnTo={returnTo} />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 outline-none"
      >
        <Outlet />
      </main>
      <footer className="border-t border-line py-4 text-center text-xs text-ink-3">
        Reviews are AI-generated. Verify before acting.{' '}
        <Link
          to="/privacy"
          className="underline hover:text-ink focus-visible:outline-2 focus-visible:outline-series"
        >
          Privacy
        </Link>
      </footer>
    </div>
  );
}
