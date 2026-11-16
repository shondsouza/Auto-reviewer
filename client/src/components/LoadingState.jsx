import { useEffect, useState } from 'react';

const SLOW_AFTER_MS = 4000;

/**
 * Spinner for a loading section. After a few seconds it explains that a free-tier server
 * may be waking up, so a cold start does not look like a broken page.
 */
export default function LoadingState({ label = 'Loading' }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div role="status" className="flex flex-col items-center gap-2 py-10 text-ink-2">
      <span
        className="h-6 w-6 animate-spin rounded-full border-2 border-line border-t-series"
        aria-hidden="true"
      />
      <p className="text-sm">{label}…</p>
      {slow && (
        <p className="max-w-sm text-center text-xs text-ink-3">
          This is taking a while. The server runs on a free tier and sleeps when idle, so the first
          request can take up to a minute.
        </p>
      )}
    </div>
  );
}
