import { glassControl } from '../lib/ui.js';

/** Friendly error with a retry button. */
export default function ErrorState({ error, onRetry }) {
  const unreachable = error?.code === 'NETWORK_ERROR';
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center">
      <p className="font-medium text-crit-fg">
        {unreachable ? 'Could not reach the server' : 'Something went wrong'}
      </p>
      <p className="max-w-md text-sm text-ink-2">
        {unreachable
          ? 'If the server is on a free tier it may be waking up. Wait a few seconds and try again.'
          : (error?.message ?? 'Please try again.')}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className={`${glassControl} min-h-10 px-4 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-series`}
        >
          Try again
        </button>
      )}
    </div>
  );
}
