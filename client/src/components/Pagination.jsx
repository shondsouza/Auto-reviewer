import { glassControl } from '../lib/ui.js';

const buttonClass = `${glassControl} min-h-10 px-4 py-1.5 text-sm focus-visible:outline-2 focus-visible:outline-series`;

/** Previous / next with "Page X of Y". Renders nothing when there is only one page. */
export default function Pagination({ page, totalPages, onPage }) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-4">
      <button
        type="button"
        className={buttonClass}
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
      >
        Previous
      </button>
      <span className="text-sm text-ink-2">
        Page {page} of {totalPages}
      </span>
      <button
        type="button"
        className={buttonClass}
        disabled={page >= totalPages}
        onClick={() => onPage(page + 1)}
      >
        Next
      </button>
    </nav>
  );
}
