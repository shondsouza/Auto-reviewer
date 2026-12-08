import { Suspense } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useMe } from '../hooks/useMe.js';
import { INSTALL_URL, SOURCE_URL } from '../lib/links.js';
import { focusRing as focus } from '../lib/ui.js';
import AccountMenu from './AccountMenu.jsx';
import AccountNotices from './AccountNotices.jsx';
import ErrorBoundary from './ErrorBoundary.jsx';
import LoadingState from './LoadingState.jsx';
import Logo from './Logo.jsx';

const navLink = ({ isActive }) =>
  `inline-flex min-h-9 items-center rounded-full px-3 text-sm transition-colors ${isActive ? 'bg-white/10 text-ink' : 'text-ink-2 hover:text-ink'} ${focus}`;

/**
 * Soft colour at the top of every app page (the landing hero's light, dimmed, and two slow
 * blobs), so the glass header and cards have something to bend. Decorative only.
 */
function Backdrop() {
  return (
    <div aria-hidden="true" className="absolute inset-x-0 top-0 -z-10 h-[44rem] overflow-hidden">
      <div className="aurora absolute inset-0 opacity-70" />
      <div className="orb orb-drift left-[6%] top-64 h-72 w-72 bg-[rgb(62_230_176/0.06)]" />
      <div className="orb orb-drift-slow right-[6%] top-80 h-64 w-64 bg-[rgb(56_189_248/0.06)]" />
    </div>
  );
}

/** Page frame: skip link, floating glass header, notices, centred content, footer. */
export default function Layout() {
  const { me } = useMe();
  const { pathname, search } = useLocation();
  const returnTo = `${pathname}${search}`;
  // Someone who is signed in and already has the App on a repository does not need the pitch.
  // Nor does someone whose repositories could not be checked: their count of 0 means "unknown".
  const showInstall = !(me?.user && (me.repoCount > 0 || me.accessDegraded));
  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <Backdrop />
      <a
        href="#main"
        className={`sr-only rounded-md bg-surface px-3 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-30 ${focus}`}
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 px-3 pt-3 sm:px-4 sm:pt-4">
        <div className="glass mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 rounded-full pl-4 pr-2">
          <Link
            to={me?.user ? '/dashboard' : '/'}
            className={`inline-flex min-h-9 items-center gap-2 rounded-full text-base font-semibold tracking-tight ${focus}`}
          >
            <Logo />
            <span>AutoReviewer</span>
          </Link>
          <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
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
            {showInstall && (
              <a
                href={INSTALL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={`glass-tint hidden min-h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-accent-ink sm:inline-flex ${focus}`}
              >
                Install free <span aria-hidden="true">→</span>
                <span className="sr-only">(opens GitHub in a new tab)</span>
              </a>
            )}
          </div>
        </div>
        {/* On small screens the links sit in a second, smaller pill under the header. */}
        <nav
          aria-label="Pages"
          className="glass mx-auto mt-2 flex w-fit items-center gap-1 rounded-full p-1 md:hidden"
        >
          <NavLink to={me?.user ? '/dashboard' : '/demo'} className={navLink}>
            {me?.user ? 'Dashboard' : 'Demo'}
          </NavLink>
          <NavLink to="/privacy" className={navLink}>
            Privacy
          </NavLink>
          {showInstall && (
            <a
              href={INSTALL_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`${navLink({ isActive: false })} sm:hidden`}
            >
              Install free <span className="sr-only">(opens GitHub in a new tab)</span>
            </a>
          )}
        </nav>
      </header>
      <AccountNotices me={me} returnTo={returnTo} />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 pb-16 pt-4 outline-none"
      >
        <ErrorBoundary resetKey={pathname}>
          <Suspense fallback={<LoadingState label="Loading page" />}>
            <Outlet context={{ me }} />
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="border-t border-white/[0.06]">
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
