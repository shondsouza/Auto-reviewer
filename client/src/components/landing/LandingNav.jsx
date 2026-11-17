import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { loginUrl } from '../../api/me.js';
import { INSTALL_URL, SOURCE_URL } from '../../lib/links.js';
import { focusRing } from '../../lib/ui.js';
import Logo from '../Logo.jsx';
import CTAButton from './CTAButton.jsx';

const LINKS = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'Demo', to: '/demo' },
  { label: 'Privacy', to: '/privacy' },
  { label: 'GitHub', href: SOURCE_URL, external: true },
];

function NavItem({ item, className, onClick }) {
  if (item.to) {
    return (
      <Link to={item.to} className={className} onClick={onClick}>
        {item.label}
      </Link>
    );
  }
  return (
    <a
      href={item.href}
      className={className}
      onClick={onClick}
      {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
    >
      {item.label}
      {item.external && <span className="sr-only"> (opens in a new tab)</span>}
    </a>
  );
}

/**
 * Sticky header for the landing page. On small screens the links fold into a menu button;
 * Escape closes it and returns focus to the button.
 */
export default function LandingNav({ me }) {
  const [open, setOpen] = useState(false);
  const button = useRef(null);
  const signIn = me?.authEnabled ? loginUrl('/dashboard') : null;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const link = `inline-flex min-h-10 items-center rounded-md px-3 text-sm text-ink-2 transition-colors hover:text-ink ${focusRing}`;
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-page/75 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4">
        <Link
          to="/"
          className={`inline-flex min-h-10 items-center gap-2 rounded-md text-lg font-semibold tracking-tight ${focusRing}`}
        >
          <Logo />
          <span>AutoReviewer</span>
        </Link>

        <nav aria-label="Main" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {LINKS.map((item) => (
              <li key={item.label}>
                <NavItem item={item} className={link} />
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-2">
          {signIn && (
            <span className="hidden md:block">
              <a href={signIn} className={link}>
                Sign in with GitHub
              </a>
            </span>
          )}
          <CTAButton href={INSTALL_URL} external className="whitespace-nowrap">
            Install free
          </CTAButton>
          <button
            ref={button}
            type="button"
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((v) => !v)}
            className={`inline-flex h-10 w-10 items-center justify-center rounded-md border border-line text-ink lg:hidden ${focusRing}`}
          >
            <span className="sr-only">{open ? 'Close menu' : 'Open menu'}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
              {open ? (
                <path
                  d="M6 6l12 12M18 6 6 18"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              ) : (
                <path
                  d="M4 7h16M4 12h16M4 17h16"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              )}
            </svg>
          </button>
        </div>
      </div>

      {open && (
        <nav
          id="mobile-menu"
          aria-label="Mobile"
          className="border-t border-line bg-page lg:hidden"
        >
          <ul className="mx-auto max-w-6xl space-y-1 px-4 py-3">
            {LINKS.map((item) => (
              <li key={item.label}>
                <NavItem item={item} className={`${link} w-full`} onClick={close} />
              </li>
            ))}
            {signIn && (
              <li>
                <a href={signIn} className={`${link} w-full`}>
                  Sign in with GitHub
                </a>
              </li>
            )}
            <li className="pt-2">
              <CTAButton href={INSTALL_URL} external className="w-full" onClick={close}>
                Install free on GitHub
              </CTAButton>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
