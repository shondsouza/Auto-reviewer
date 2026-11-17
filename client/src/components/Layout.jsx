import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useMe } from '../hooks/useMe.js';
import { INSTALL_URL, SOURCE_URL } from '../lib/links.js';
import { focusRing as focus } from '../lib/ui.js';
import AccountMenu from './AccountMenu.jsx';
import AccountNotices from './AccountNotices.jsx';
import LoadingState from './LoadingState.jsx';
import Logo from './Logo.jsx';

const navLink = ({ isActive }) =>
  `inline-flex min-h-9 items-center rounded-md px-2 text-sm ${isActive ? 'text-ink' : 'text-ink-2 hover:text-ink'} ${focus}`;

/** Page frame: skip link, sticky header, notices, centred content, footer. */
export default function Layout() {
  const { me } = useMe();
  const { pathname, search } = useLocation();
  const returnTo = `${pathname}${search}`;
  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className={`sr-only rounded-md bg-surface px-3 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-30 ${focus}`}
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-line bg-page/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
          <Link
            to="/"
            className={`inline-flex min-h-9 items-center gap-2 rounded-md text-lg font-semibold tracking-tight ${focus}`}
          >
            <Logo />
            <span>AutoReviewer</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-4 md:flex">
            {me?.user ? (
              <NavLink to="/dashboard" className={navLink}>
                Dashboard
              </NavLink>
            ) : (
              <NavLink to="/demo" className={navLink}>
                Demo
              </NavLink>
            )}
            <NavLink to="/privacy" className={navLink}>
              Privacy
            </NavLink>
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={navLink({ isActive: false })}
            >
              Source <span className="sr-only">on GitHub (opens in a new tab)</span>
            </a>
          </nav>
          <div className="flex items-center gap-2">
            <AccountMenu me={me} returnTo={returnTo} />
            <a
              href={INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`hidden min-h-9 items-center gap-1.5 rounded-md bg-accent px-3 text-sm font-medium text-accent-ink hover:bg-[#62eec1] sm:inline-flex ${focus}`}
            >
              Install free <span aria-hidden="true">→</span>
              <span className="sr-only">(opens GitHub in a new tab)</span>
            </a>
          </div>
        </div>
      </header>
      <AccountNotices me={me} returnTo={returnTo} />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none"
      >
        <Suspense fallback={<LoadingState label="Loading page" />}>
          <Outlet context={{ me }} />
        </Suspense>
      </main>
      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs text-ink-3">
          <span className="inline-flex items-center gap-2">
            <Logo size={16} /> AutoReviewer · reviews are AI-generated, verify before acting.
          </span>
          <span className="flex gap-4">
            <Link to="/privacy" className={`underline hover:text-ink ${focus}`}>
              Privacy
            </Link>
            <a
              href={SOURCE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`underline hover:text-ink ${focus}`}
            >
              Source
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
}
