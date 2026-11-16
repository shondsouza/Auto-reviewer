import { Link, Outlet } from 'react-router-dom';

/** Page frame: header with the app name, centred content, footer. */
export default function Layout() {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-6xl items-baseline gap-3 px-4 py-4">
          <Link
            to="/"
            className="text-lg font-semibold focus-visible:outline-2 focus-visible:outline-series"
          >
            🛡️ pr-sentinel
          </Link>
          <span className="hidden text-sm text-ink-3 sm:inline">AI pull request reviews</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">
        <Outlet />
      </main>
      <footer className="border-t border-line py-4 text-center text-xs text-ink-3">
        Reviews are AI-generated. Verify before acting.
      </footer>
    </div>
  );
}
