import { useEffect, useRef, useState } from 'react';
import { loginUrl, logout } from '../api/me.js';

const button =
  'inline-flex min-h-9 items-center gap-2 rounded-md border border-line px-3 text-sm hover:bg-page focus-visible:outline-2 focus-visible:outline-series';

/** "Sign in with GitHub" for visitors; avatar and a sign-out menu for signed-in users. */
export default function AccountMenu({ me, returnTo }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const root = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !root.current?.contains(e.target))
        setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  if (!me?.authEnabled) return null;

  if (!me.user) {
    return (
      <a href={loginUrl(returnTo)} className={button}>
        Sign in with GitHub
      </a>
    );
  }

  const signOut = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await logout();
      window.location.assign('/'); // a fresh load, so nothing from the session lingers on screen
    } catch {
      setFailed(true);
      setBusy(false);
    }
  };

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        className={button}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((v) => !v)}
      >
        {me.user.avatarUrl && (
          <img src={me.user.avatarUrl} alt="" width="20" height="20" className="rounded-full" />
        )}
        <span>{me.user.login}</span>
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 z-10 mt-1 min-w-40 rounded-md border border-line bg-surface p-1 shadow"
        >
          {me.isAdmin && (
            <a
              href="/admin"
              role="menuitem"
              className="flex min-h-9 w-full items-center rounded px-3 text-left text-sm hover:bg-page focus-visible:outline-2 focus-visible:outline-series"
            >
              Admin
            </a>
          )}
          <button
            type="button"
            role="menuitem"
            disabled={busy}
            onClick={signOut}
            className="flex min-h-9 w-full items-center rounded px-3 text-left text-sm hover:bg-page focus-visible:outline-2 focus-visible:outline-series disabled:opacity-50"
          >
            {busy ? 'Signing out…' : 'Sign out'}
          </button>
          {failed && (
            <p role="alert" className="px-3 pb-2 text-xs text-crit-fg">
              Could not sign out. Try again.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
