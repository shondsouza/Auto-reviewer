const buttonClass =
  'rounded-md border border-line bg-surface min-h-9 px-3 py-1.5 text-sm hover:bg-page focus-visible:outline-2 focus-visible:outline-series disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-surface';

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
